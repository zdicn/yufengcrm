'use strict';
const express = require('express');
const { requireAuth } = require('../auth');
const skills = require('../services/skills');

const router = express.Router();
router.use(requireAuth);

router.get('/catalog', (req, res) => {
  res.json({ catalog: skills.all() });
});

module.exports = router;
