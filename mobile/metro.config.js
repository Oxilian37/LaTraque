const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
// Le code partagé avec le serveur vit dans ../shared.
config.watchFolders = [...(config.watchFolders || []), path.resolve(__dirname, '../shared')];
module.exports = config;
