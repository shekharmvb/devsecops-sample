'use strict';

const express = require('express');
const helmet = require('helmet');

const app = express();

// Security headers (keeps the ZAP baseline scan quiet on common header findings)
app.use(helmet());
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

const items = [
  { id: 1, name: 'alpha' },
  { id: 2, name: 'bravo' },
];

app.get('/', (_req, res) => {
  res.type('text/html').send('<!doctype html><html lang="en"><head><title>DevSecOps Sample</title></head><body><h1>DevSecOps sample app</h1></body></html>');
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.get('/api/items', (_req, res) => res.json(items));

app.get('/api/items/:id', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id)) return res.status(400).json({ error: 'id must be a number' });
  const item = items.find((i) => i.id === id);
  if (!item) return res.status(404).json({ error: 'not found' });
  return res.json(item);
});

app.post('/api/items', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 50) return res.status(400).json({ error: 'name is required (max 50 chars)' });
  const item = { id: items.length + 1, name };
  items.push(item);
  return res.status(201).json(item);
});

app.use((_req, res) => res.status(404).json({ error: 'not found' }));

module.exports = app;
