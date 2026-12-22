import { Op } from "sequelize";

import {
  CampaniaComercio,
  ComercioAsociado,
} from "../../models/fidelizacion/index.js";

export const obtenerComerciosAsignadosCampania = async ({
  campaniaId,
  transaction,
}) => {
  const asignaciones = await CampaniaComercio.findAll({
    where: {
      campania_id: campaniaId,
      activo: true,
    },
    attributes: ["comercio_id"],
    transaction,
  });

  return asignaciones.map((item) =>
    String(item.comercio_id)
  );
};

export const sincronizarComerciosCampania = async ({
  campaniaId,
  tipo,
  comerciosIds = [],
  userId = null,
  transaction,
}) => {
  if (!transaction) {
    throw new Error(
      "La asignación requiere una transacción"
    );
  }

  if (!Array.isArray(comerciosIds)) {
    const error = new Error(
      "comercios_ids debe ser un arreglo"
    );

    error.status = 400;
    throw error;
  }

  // Normalizar los identificadores sin perder
  // precisión de los campos BIGINT.

  const ids = [
    ...new Set(
      comerciosIds.map((id) => String(id).trim())
    ),
  ];

  if (
    ids.some(
      (id) =>
        !/^[1-9]\d*$/.test(id) ||
        BigInt(id) > 9223372036854775807n
    )
  ) {
    const error = new Error(
      "Existen identificadores de comercios inválidos"
    );

    error.status = 400;
    throw error;
  }

  // Si la campaña deja de ser por comercio,
  // desactivar todas sus asignaciones.

  if (tipo !== "por_comercio") {
    await CampaniaComercio.update(
      {
        activo: false,
        updated_by: userId,
      },
      {
        where: {
          campania_id: campaniaId,
          activo: true,
        },
        transaction,
      }
    );

    return [];
  }

  // Verificar que los comercios existan.

  if (ids.length > 0) {
    const comercios = await ComercioAsociado.findAll({
      where: {
        id: {
          [Op.in]: ids,
        },
      },
      attributes: ["id"],
      transaction,
    });

    if (comercios.length !== ids.length) {
      const error = new Error(
        "Uno o más comercios seleccionados no existen"
      );

      error.status = 400;
      throw error;
    }
  }

  // Obtener las asignaciones actuales,
  // incluyendo las desactivadas.

  const asignacionesActuales =
    await CampaniaComercio.findAll({
      where: {
        campania_id: campaniaId,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

  const asignacionesMap = new Map(
    asignacionesActuales.map((item) => [
      String(item.comercio_id),
      item,
    ])
  );

  const idsSeleccionados = new Set(ids);

  // Desactivar los comercios que fueron
  // quitados de la selección.

  for (const asignacion of asignacionesActuales) {
    const comercioId = String(
      asignacion.comercio_id
    );

    if (
      asignacion.activo &&
      !idsSeleccionados.has(comercioId)
    ) {
      await asignacion.update(
        {
          activo: false,
          updated_by: userId,
        },
        { transaction }
      );
    }
  }

  // Crear o reactivar las asignaciones
  // correspondientes a la selección actual.

  for (const comercioId of ids) {
    const asignacion =
      asignacionesMap.get(comercioId);

    if (asignacion) {
      if (!asignacion.activo) {
        await asignacion.update(
          {
            activo: true,
            updated_by: userId,
          },
          { transaction }
        );
      }
    } else {
      await CampaniaComercio.create(
        {
          campania_id: campaniaId,
          comercio_id: comercioId,
          activo: true,
          created_by: userId,
          updated_by: userId,
        },
        { transaction }
      );
    }
  }

  return ids;
};