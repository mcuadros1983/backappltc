import { Op } from "sequelize";

import {
  CampaniaFidelizacion,
  CampaniaComercio,
} from "../../models/fidelizacion/index.js";

// =====================================================
// CONDICIONES GENERALES DE VIGENCIA
// =====================================================

const obtenerCondicionesVigencia = (ahora) => {
  return {
    estado: "activa",

    fecha_inicio: {
      [Op.lte]: ahora,
    },

    [Op.or]: [
      {
        fecha_fin: null,
      },
      {
        fecha_fin: {
          [Op.gte]: ahora,
        },
      },
    ],
  };
};

// =====================================================
// ORDEN DE PRIORIDAD DE CAMPAÑAS
// =====================================================

const ordenCampanias = [
  ["prioridad", "DESC"],
  ["createdAt", "DESC"],
  ["id", "DESC"],
];

// =====================================================
// OBTENER CAMPAÑA GENERAL ACTIVA
// =====================================================

export const obtenerCampaniaActivaGeneral = async ({
  ahora = new Date(),
  transaction,
} = {}) => {

  return CampaniaFidelizacion.findOne({
    where: {
      ...obtenerCondicionesVigencia(ahora),

      tipo: "general",
    },

    order: ordenCampanias,

    transaction,
  });
};

// =====================================================
// OBTENER CAMPAÑA ESPECÍFICA DE UN COMERCIO
// =====================================================

export const obtenerCampaniaActivaEspecifica = async (
  comercioId,
  {
    ahora = new Date(),
    transaction,
  } = {}
) => {

  return CampaniaFidelizacion.findOne({
    where: {
      ...obtenerCondicionesVigencia(ahora),

      tipo: "por_comercio",
    },

    include: [
      {
        model: CampaniaComercio,

        as: "asignacionesComercios",

        attributes: [],

        required: true,

        where: {
          comercio_id: comercioId,

          activo: true,
        },
      },
    ],

    order: ordenCampanias,

    transaction,
  });
};

// =====================================================
// RESOLVER CAMPAÑA ACTIVA PARA UN COMERCIO
// =====================================================

export const obtenerCampaniaActivaParaComercio = async (
  comercioId,
  {
    transaction,
  } = {}
) => {

  if (
    comercioId === null ||
    comercioId === undefined ||
    !/^[1-9]\d*$/.test(String(comercioId))
  ) {
    throw new Error(
      "Se requiere un comercio_id válido para resolver la campaña"
    );
  }

  const ahora = new Date();

  // 1. Buscar una campaña específica del comercio.

  const campaniaEspecifica =
    await obtenerCampaniaActivaEspecifica(
      comercioId,
      {
        ahora,
        transaction,
      }
    );

  if (campaniaEspecifica) {
    return campaniaEspecifica;
  }

  // 2. Si no existe una específica,
  // buscar una campaña general vigente.

  const campaniaGeneral =
    await obtenerCampaniaActivaGeneral({
      ahora,
      transaction,
    });

  if (campaniaGeneral) {
    return campaniaGeneral;
  }

  // 3. No existe ninguna campaña disponible.

  return null;
};