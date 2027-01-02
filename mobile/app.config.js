// Le fichier Firebase (google-services.json) n'est pas dans ce dépôt public : EAS le fournit au moment de la construction.
module.exports = ({ config }) => (process.env.GOOGLE_SERVICES_JSON ? { ...config, android: { ...config.android, googleServicesFile: process.env.GOOGLE_SERVICES_JSON } } : config);
