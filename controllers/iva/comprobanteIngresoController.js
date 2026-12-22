import ComprobanteIngreso from "../../models/iva/comprobanteingreso.js";

// ============================================================
// NORMALIZAR PERCEPCIÓN DE INGRESOS BRUTOS
// ============================================================

const normalizarPercepcionIIBB = (valor) => {

  if (
    valor == null ||
    String(valor).trim() === ""
  ) {
    return null;
  }

  const importe = Number(valor);

  if (
    !Number.isFinite(importe) ||
    importe < 0 ||
    importe > 9999999999.99
  ) {
    throw new Error(
      "El importe de Percepción Ingresos Brutos no es válido."
    );
  }

  return Number(importe.toFixed(2));
};

// ============================================================
// CALCULAR TOTAL DEL COMPROBANTE
// ============================================================

const calcularTotalComprobante = (datos) => {

  const neto = Number(datos.neto || 0);
  const iva105 = Number(datos.iva105 || 0);
  const iva21 = Number(datos.iva21 || 0);
  const percepcion = Number(datos.percepcion_iibb || 0);

  const importes = [
    neto,
    iva105,
    iva21,
    percepcion,
  ];

  if (!importes.every(Number.isFinite)) {
    throw new Error(
      "Los importes del comprobante no son válidos."
    );
  }

  const totalCentavos = importes.reduce(
    (acc, importe) =>
      acc + Math.round(importe * 100),
    0
  );

  return totalCentavos / 100;
};

// Crear
// export const crearComprobanteIngreso = async (req, res) => {
//   try {
//     const nuevo = await ComprobanteIngreso.create(req.body);
//     res.status(201).json(nuevo);
//   } catch (error) {
//     res.status(500).json({ error: 'Error al crear el comprobante de ingreso', detalle: error.message });
//   }
// };

export const crearComprobanteIngreso = async (req, res) => {
  try {
    console.log("📥 Datos recibidos para crear comprobante:", req.body);

    // Convertir string vacío a null en todos los campos que deben ser integer o null
    const camposAConvertir = [
      "tipocomprobante_id",
      "ptoventa_id",
      "libroiva_id",
      "cliente_id",
      "imputacioncontable_id",
      "ctactecliente_id",
      "formapago_id",
      "empresa_id"
    ];

    camposAConvertir.forEach((campo) => {
      if (req.body[campo] === "") {
        req.body[campo] = null;
        console.log(`⚠️ Campo '${campo}' venía vacío, se transformó a null`);
      }
    });

    // ============================================================
    // PERCEPCIÓN INGRESOS BRUTOS
    // ============================================================

    try {

      req.body.percepcion_iibb =
        normalizarPercepcionIIBB(
          req.body.percepcion_iibb
        );

      // Si existe percepción, garantizar que esté incluida
      // en el total del comprobante.

      if (req.body.percepcion_iibb != null) {

        req.body.total =
          calcularTotalComprobante(req.body);
      }

    } catch (error) {

      return res.status(400).json({
        error: error.message,
      });
    }

    const nuevo = await ComprobanteIngreso.create(req.body);
    console.log("✅ Comprobante creado correctamente:", nuevo);
    res.status(201).json(nuevo);
  } catch (error) {
    console.error("❌ Error al crear comprobante de ingreso:");
    console.error("📛 Mensaje:", error.message);
    console.error("📛 Stack:", error.stack);

    if (error.errors) {
      error.errors.forEach((err) => {
        console.error(`🔎 Campo con error: ${err.path} - Mensaje: ${err.message}`);
      });
    }

    res.status(500).json({
      error: "Error al crear el comprobante de ingreso",
      detalle: error.message,
    });
  }
};


// Listar todos
// export const listarComprobantesIngreso = async (req, res) => {
//   try {
//     const lista = await ComprobanteIngreso.findAll();
//     res.status(200).json(lista);
//   } catch (error) {
//     res.status(500).json({ error: 'Error al listar comprobantes de ingreso' });
//   }
// };

// Listar todos
export const listarComprobantesIngreso = async (req, res) => {
  try {
    const { empresa_id } = req.query;

    const where = empresa_id
      ? { empresa_id: parseInt(empresa_id) } // Solo los de esa empresa
      : {}; // Todos (modo unificado)

    const lista = await ComprobanteIngreso.findAll({ where });
    res.status(200).json(lista);
  } catch (error) {
    res.status(500).json({ error: 'Error al listar comprobantes de ingreso', detalle: error.message });
  }
};


// Obtener por ID
export const obtenerComprobanteIngresoPorId = async (req, res) => {
  try {
    const item = await ComprobanteIngreso.findByPk(req.params.id);
    if (!item) return res.status(404).json({ error: 'Comprobante no encontrado' });
    res.status(200).json(item);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener el comprobante' });
  }
};

// Actualizar
// Actualizar
export const actualizarComprobanteIngreso = async (req, res) => {

  try {

    const item = await ComprobanteIngreso.findByPk(
      req.params.id
    );

    if (!item) {

      return res.status(404).json({
        error: "Comprobante no encontrado",
      });
    }

    const datos = {
      ...req.body,
    };

    // ========================================================
    // NORMALIZAR PERCEPCIÓN INGRESOS BRUTOS
    // ========================================================

    const recibePercepcion =
      Object.prototype.hasOwnProperty.call(
        datos,
        "percepcion_iibb"
      );

    try {

      if (recibePercepcion) {

        datos.percepcion_iibb =
          normalizarPercepcionIIBB(
            datos.percepcion_iibb
          );
      }

      // Combinar valores existentes con los nuevos.
      // Esto permite realizar actualizaciones parciales.

      const datosFinales = {
        ...item.get({ plain: true }),
        ...datos,
      };

      const camposImporte = [
        "neto",
        "iva105",
        "iva21",
        "percepcion_iibb",
        "total",
      ];

      const modificaImportes =
        camposImporte.some((campo) =>
          Object.prototype.hasOwnProperty.call(
            datos,
            campo
          )
        );

      const teniaPercepcion =
        item.percepcion_iibb != null;

      const tienePercepcion =
        datosFinales.percepcion_iibb != null;

      // Recalcular si existe una percepción o si se está
      // eliminando una percepción anteriormente registrada.

      if (
        modificaImportes &&
        (teniaPercepcion || tienePercepcion)
      ) {

        datos.total =
          calcularTotalComprobante(datosFinales);
      }

    } catch (error) {

      return res.status(400).json({
        error: error.message,
      });
    }

    // ========================================================
    // GUARDAR COMPROBANTE
    // ========================================================

    await item.update(datos);

    return res.status(200).json(item);

  } catch (error) {

    console.error(
      "Error al actualizar comprobante de ingreso:",
      error
    );

    return res.status(500).json({
      error: "Error al actualizar el comprobante",
      detalle: error.message,
    });
  }
};

// Eliminar
export const eliminarComprobanteIngreso = async (req, res) => {
  try {
    const item = await ComprobanteIngreso.findByPk(req.params.id);
    if (!item) return res.status(404).json({ error: 'Comprobante no encontrado' });
    await item.destroy();
    res.status(200).json({ mensaje: 'Comprobante eliminado correctamente' });
  } catch (error) {
    res.status(500).json({ error: 'Error al eliminar el comprobante' });
  }
};
