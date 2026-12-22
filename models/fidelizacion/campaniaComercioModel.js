import { DataTypes } from "sequelize";
import { sequelize } from "../../config/database.js";

const CampaniaComercio = sequelize.define(
  "CampaniaComercio",
  {
    id: {
      type: DataTypes.BIGINT,
      autoIncrement: true,
      primaryKey: true,
    },

    campania_id: {
      type: DataTypes.BIGINT,
      allowNull: false,
      references: {
        model: "campanias_fidelizacion",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "CASCADE",
    },

    comercio_id: {
      type: DataTypes.BIGINT,
      allowNull: false,
      references: {
        model: "comercios_asociados",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "CASCADE",
    },

    activo: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },

    created_by: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },

    updated_by: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },
  },
  {
    tableName: "campanias_comercios",
    timestamps: true,

    indexes: [
      {
        unique: true,
        fields: ["campania_id", "comercio_id"],
      },
      {
        fields: ["comercio_id", "activo"],
      },
    ],
  }
);

export default CampaniaComercio;