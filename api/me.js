'use strict';
const { route } = require('../api-core');
module.exports = async (req, res) => { await route(req.method, req.url, req, res); };
