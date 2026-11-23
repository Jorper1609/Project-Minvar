// MingoVerse - main server: HTTP API + static client + WebSocket rooms.
const http = require('http');
const path = require('path');
const express = require('express');
const api = require('./api');
const { RoomServer } = require('./rooms');

const PORT = +(process.env.PORT || 3307);
const app = express();

app.get('/health', (req, res) => res.json({ ok: true, ts: Date.now() }));
app.use('/api', api);
app.use(express.static(path.join(__dirname, '..', '..', 'client')));

const server = http.createServer(app);
new RoomServer(server);

server.listen(PORT, () => console.log(`MingoVerse server listening on :${PORT}`));
