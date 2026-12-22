import { sequelize } from "../../config/database.js";

import {
  CampaniaFidelizacion,
  PremioCliente,
  ComercioAsociado,
} from "../../models/fidelizacion/index.js";

import {
  obtenerComerciosAsignadosCampania,
  sincronizarComerciosCampania,
} from "../../services/fidelizacion/campaignAssignmentService.js";

const includeCampania = [
  {
    model: PremioCliente,
    as: "premios",
    required: false,
  },
  {
    model: ComercioAsociado,
    as: "comerciosAsignados",
    attributes: [
      "id",
      "nombre_fantasia",
      "razon_social",
      "estado",
      "habilitado",
    ],
    through: {
      attributes: [],
      where: {
        activo: true,
      },
    },
    required: false,
  },
];

const formatearCampania = (campania) => {
  const data = campania.toJSON();

  const comercios =
    data.tipo === "por_comercio"
      ? data.comerciosAsignados || []
      : [];

  return {
    ...data,
    comerciosAsignados: comercios,
    comercios_ids: comercios.map(
      (comercio) => String(comercio.id)
    ),
  };
};

const validarAsignacionesCampania = ({
  tipo,
  estado,
  comerciosIds,
}) => {
  if (
    tipo === "por_comercio" &&
    estado === "activa" &&
    comerciosIds.length === 0
  ) {
    const error = new Error(
      "Una campaña activa por comercio debe tener al menos un comercio asignado"
    );

    error.status = 400;

    throw error;
  }
};


export const listarCampaniasFidelizacion = async (req, res) => {
  try {
    const campanias = await CampaniaFidelizacion.findAll({
      include: includeCampania,
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      ok: true,
      data: campanias.map(formatearCampania),
    });
  } catch (error) {
    console.error("[listarCampaniasFidelizacion]", error);

    return res.status(500).json({
      ok: false,
      message: "Error al listar campañas",
      error: error.message,
    });
  }
};

export const obtenerCampaniaFidelizacionPorId = async (req, res) => {
  try {
    const { id } = req.params;

    const campania = await CampaniaFidelizacion.findByPk(id, {
      include: includeCampania,
    });

    if (!campania) {
      return res.status(404).json({
        ok: false,
        message: "Campaña no encontrada",
      });
    }

    return res.json({
      ok: true,
      data: formatearCampania(campania),
    });
  } catch (error) {
    console.error("[obtenerCampaniaFidelizacionPorId]", error);

    return res.status(500).json({
      ok: false,
      message: "Error al obtener campaña",
      error: error.message,
    });
  }
};

export const crearCampaniaFidelizacion = async (req, res) => {
  try {
    const {
      nombre,
      descripcion,
      fecha_inicio,
      fecha_fin,
      estado,
      prioridad,
      tipo,
      comercios_ids = [],
    } = req.body;

    if (!nombre || !fecha_inicio) {
      return res.status(400).json({
        ok: false,
        message: "Los campos nombre y fecha_inicio son obligatorios",
      });
    }

    const userId = req.user?.id || req.usuario?.id || null;

    const tipoCampania = tipo || "general";
    const estadoCampania = estado || "borrador";

    const resultado = await sequelize.transaction(
      async (transaction) => {

        // Crear la campaña.

        const campania = await CampaniaFidelizacion.create(
          {
            nombre,
            descripcion,
            fecha_inicio,
            fecha_fin,
            estado: estadoCampania,
            prioridad: prioridad ?? 1,
            tipo: tipoCampania,
            created_by: userId,
            updated_by: userId,
          },
          { transaction }
        );

        // Crear las asignaciones correspondientes.

        const comerciosAsignados =
          await sincronizarComerciosCampania({
            campaniaId: campania.id,
            tipo: tipoCampania,
            comerciosIds: comercios_ids,
            userId,
            transaction,
          });

        // Validar las asignaciones antes de confirmar.

        validarAsignacionesCampania({
          tipo: tipoCampania,
          estado: estadoCampania,
          comerciosIds: comerciosAsignados,
        });

        // Recuperar la campaña con sus relaciones.

        const campaniaCompleta =
          await CampaniaFidelizacion.findByPk(
            campania.id,
            {
              include: includeCampania,
              transaction,
            }
          );

        return formatearCampania(campaniaCompleta);
      }
    );

    return res.status(201).json({
      ok: true,
      message: "Campaña creada correctamente",
      data: resultado,
    });

  } catch (error) {
    console.error("[crearCampaniaFidelizacion]", error);

    return res.status(error.status || 500).json({
      ok: false,
      message:
        error.status === 400
          ? error.message
          : "Error al crear campaña",
      error: error.message,
    });
  }
};
export const actualizarCampaniaFidelizacion = async (req, res) => {
  try {
    const { id } = req.params;

    const {
      nombre,
      descripcion,
      fecha_inicio,
      fecha_fin,
      estado,
      prioridad,
      tipo,
      comercios_ids,
    } = req.body;

    const userId = req.user?.id || req.usuario?.id || null;

    const resultado = await sequelize.transaction(
      async (transaction) => {

        // Buscar y bloquear temporalmente la campaña.

        const campania = await CampaniaFidelizacion.findByPk(
          id,
          {
            transaction,
            lock: transaction.LOCK.UPDATE,
          }
        );

        if (!campania) {
          const error = new Error("Campaña no encontrada");

          error.status = 404;

          throw error;
        }

        const tipoAnterior = campania.tipo;
        const tipoNuevo = tipo ?? campania.tipo;
        const estadoNuevo = estado ?? campania.estado;

        // Actualizar los datos generales.

        await campania.update(
          {
            nombre: nombre ?? campania.nombre,

            descripcion:
              descripcion !== undefined
                ? descripcion
                : campania.descripcion,

            fecha_inicio:
              fecha_inicio ?? campania.fecha_inicio,

            fecha_fin:
              fecha_fin !== undefined
                ? fecha_fin
                : campania.fecha_fin,

            estado: estadoNuevo,

            prioridad: prioridad ?? campania.prioridad,

            tipo: tipoNuevo,

            updated_by: userId,
          },
          { transaction }
        );

        let comerciosAsignados = [];

        // Si deja de ser una campaña por comercio,
        // desactivar todas las asignaciones.

        if (tipoNuevo !== "por_comercio") {

          comerciosAsignados =
            await sincronizarComerciosCampania({
              campaniaId: campania.id,
              tipo: tipoNuevo,
              comerciosIds: [],
              userId,
              transaction,
            });

        } else if (comercios_ids !== undefined) {

          // Si se recibió una lista de comercios,
          // sincronizar las asignaciones.

          comerciosAsignados =
            await sincronizarComerciosCampania({
              campaniaId: campania.id,
              tipo: tipoNuevo,
              comerciosIds: comercios_ids,
              userId,
              transaction,
            });

        } else if (tipoAnterior !== "por_comercio") {

          // Si cambia de tipo y no se enviaron comercios,
          // comenzar sin asignaciones.

          comerciosAsignados =
            await sincronizarComerciosCampania({
              campaniaId: campania.id,
              tipo: tipoNuevo,
              comerciosIds: [],
              userId,
              transaction,
            });

        } else {

          // Si no se recibió una lista nueva,
          // conservar las asignaciones existentes.

          comerciosAsignados =
            await obtenerComerciosAsignadosCampania({
              campaniaId: campania.id,
              transaction,
            });
        }

        // Validar el estado final de la campaña.

        validarAsignacionesCampania({
          tipo: tipoNuevo,
          estado: estadoNuevo,
          comerciosIds: comerciosAsignados,
        });

        // Recuperar la campaña actualizada.

        const campaniaCompleta =
          await CampaniaFidelizacion.findByPk(
            campania.id,
            {
              include: includeCampania,
              transaction,
            }
          );

        return formatearCampania(campaniaCompleta);
      }
    );

    return res.json({
      ok: true,
      message: "Campaña actualizada correctamente",
      data: resultado,
    });

  } catch (error) {
    console.error("[actualizarCampaniaFidelizacion]", error);

    return res.status(error.status || 500).json({
      ok: false,
      message:
        error.status === 400 || error.status === 404
          ? error.message
          : "Error al actualizar campaña",
      error: error.message,
    });
  }
};

export const activarCampaniaFidelizacion = async (req, res) => {
  try {
    const { id } = req.params;

    const userId = req.user?.id || req.usuario?.id || null;

    const resultado = await sequelize.transaction(
      async (transaction) => {

        const campania = await CampaniaFidelizacion.findByPk(
          id,
          {
            transaction,
            lock: transaction.LOCK.UPDATE,
          }
        );

        if (!campania) {
          const error = new Error("Campaña no encontrada");

          error.status = 404;

          throw error;
        }

        let comerciosAsignados = [];

        if (campania.tipo === "por_comercio") {

          comerciosAsignados =
            await obtenerComerciosAsignadosCampania({
              campaniaId: campania.id,
              transaction,
            });
        }

        validarAsignacionesCampania({
          tipo: campania.tipo,
          estado: "activa",
          comerciosIds: comerciosAsignados,
        });

        await campania.update(
          {
            estado: "activa",
            updated_by: userId,
          },
          { transaction }
        );

        const campaniaCompleta =
          await CampaniaFidelizacion.findByPk(
            campania.id,
            {
              include: includeCampania,
              transaction,
            }
          );

        return formatearCampania(campaniaCompleta);
      }
    );

    return res.json({
      ok: true,
      message: "Campaña activada correctamente",
      data: resultado,
    });

  } catch (error) {
    console.error("[activarCampaniaFidelizacion]", error);

    return res.status(error.status || 500).json({
      ok: false,
      message:
        error.status === 400 || error.status === 404
          ? error.message
          : "Error al activar campaña",
      error: error.message,
    });
  }
};

export const pausarCampaniaFidelizacion = async (req, res) => {
  try {
    const { id } = req.params;

    const campania = await CampaniaFidelizacion.findByPk(id);

    if (!campania) {
      return res.status(404).json({
        ok: false,
        message: "Campaña no encontrada",
      });
    }

    const userId = req.user?.id || req.usuario?.id || null;

    await campania.update({
      estado: "pausada",
      updated_by: userId,
    });

    return res.json({
      ok: true,
      message: "Campaña pausada correctamente",
      data: campania,
    });
  } catch (error) {
    console.error("[pausarCampaniaFidelizacion]", error);
    return res.status(500).json({
      ok: false,
      message: "Error al pausar campaña",
      error: error.message,
    });
  }
};

export const finalizarCampaniaFidelizacion = async (req, res) => {
  try {
    const { id } = req.params;

    const campania = await CampaniaFidelizacion.findByPk(id);

    if (!campania) {
      return res.status(404).json({
        ok: false,
        message: "Campaña no encontrada",
      });
    }

    const userId = req.user?.id || req.usuario?.id || null;

    await campania.update({
      estado: "finalizada",
      updated_by: userId,
    });

    return res.json({
      ok: true,
      message: "Campaña finalizada correctamente",
      data: campania,
    });
  } catch (error) {
    console.error("[finalizarCampaniaFidelizacion]", error);
    return res.status(500).json({
      ok: false,
      message: "Error al finalizar campaña",
      error: error.message,
    });
  }
};