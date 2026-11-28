/**
 * Proxies keep browser calls same-origin; Angular CLI forwards server-side (no CORS).
 */
const PROXY_CONFIG = [
  {
    context: ['/api-onibus'],
    target: 'https://its.mobilidade.rio',
    secure: true,
    changeOrigin: true,
    logLevel: 'debug',
    pathRewrite: {
      '^/api-onibus': '',
    },
  },
  {
    context: ['/api-gtfs'],
    target: 'https://dados.mobilidade.rio',
    secure: true,
    changeOrigin: true,
    logLevel: 'debug',
    pathRewrite: {
      '^/api-gtfs': '',
    },
  },
];

module.exports = PROXY_CONFIG;
