const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");
// Règles et types partagés avec le web : dossier voisin, à surveiller en plus de l'application.
const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, "../src/domain"), path.resolve(__dirname, "../src/lib")];
module.exports = config;
