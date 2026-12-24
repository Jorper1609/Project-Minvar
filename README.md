# MingoVerse

Universo de videojuegos 3D multijugador y persistente que se ejecuta íntegramente en el navegador.
Autoalojado con Docker (optimizado para NAS Synology DS224+). Lema: *"Espacio"*.

El renderizado 3D y la física ocurren **en el cliente** (Three.js + simulación propia).
El servidor solo gestiona cuentas, guardados, catálogo de mapas, salas multijugador,
validación de resultados, economía y clasificaciones — consumo de CPU/RAM muy bajo.

## Estructura

```
mingoverse/
├── Dockerfile              # imagen node:20-alpine con healthcheck
├── docker-compose.yml      # despliegue en puerto 3307 + volumen persistente
├── .env.example            # variables de entorno
├── client/                 # juego 3D (Three.js, módulos ES)
│   ├── index.html
│   ├── css/ui.css
│   └── js/
│       ├── main.js         # arranque
│       ├── net.js          # API HTTP + token
│       ├── save.js         # SaveManager: autoguardado, conflictos, modo offline
│       ├── ui.js           # menú principal y 15 secciones conectadas al backend
│       └── game/
│           ├── world.js    # construcción procedural del mapa (temas, clima, decorado)
│           ├── physics.js  # física de coches/barcos/naves/personaje
│           ├── character.js# personaje 3ª persona (correr, saltar, sable, arma)
│           ├── session.js  # bucle de juego: carrera / batalla / exploración / split-screen
│           └── audio.js    # SFX sintetizados (motor, sable, impactos…)
└── server/                 # backend Node.js
    ├── src/
    │   ├── index.js        # HTTP + estáticos + WebSocket
    │   ├── api.js          # auth, saves, catálogo, resultados, economía, amigos, editor
    │   ├── auth.js         # scrypt, sesiones, anti fuerza-bruta
    │   ├── db.js           # SQLite (WAL), migraciones, backups automáticos
    │   ├── maps.js         # generador procedural del catálogo (hasta 5000 mapas)
    │   ├── rooms.js        # salas multijugador WS (carreras y batallas autoritativas)
    │   └── content.js      # vehículos, armas, sables, historia (8 capítulos)
    └── test/run-tests.js   # suite e2e (npm test): 33 verificaciones
```

## Instalación (Synology / cualquier Docker)

```bash
cp .env.example .env
docker compose up -d --build
# Abrir http://<IP-del-NAS>:3307
```

- **Volumen `mingoverse_data`**: toda la base de datos y copias de seguridad. Sobrevive a
  `docker compose down`, actualizaciones de imagen y reinicios del NAS.
- **Healthcheck**: `/health` cada 30 s; `restart: unless-stopped`.
- **Backups**: el servidor copia automáticamente la BD a `<volumen>/backups/` (últimas 12).
  Backup manual:
  `docker run --rm -v mingoverse_data:/data -v $(pwd):/out alpine cp /data/mingoverse.db /out/backup.db`
- **Reverse proxy**: necesita reescritura WebSocket en `/ws`:
  ```nginx
  location / { proxy_pass http://127.0.0.1:3307; }
  location /ws {
    proxy_pass http://127.0.0.1:3307;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
  }
  ```
- **Sin Internet**: el juego funciona completamente en LAN; no depende de servicios externos.

## Actualización sin pérdida de datos

```bash
git pull && docker compose up -d --build
```
Las migraciones SQL son idempotentes (`CREATE TABLE IF NOT EXISTS`) y los datos viven en el volumen.

## Recuperación ante errores

1. Detener: `docker compose down`
2. Restaurar backup dentro del volumen:
   `docker run --rm -v mingoverse_data:/data -v $(pwd):/in alpine cp /in/backup.db /data/mingoverse.db`
3. Arrancar: `docker compose up -d`
4. Cada guardado tiene además 20 versiones históricas en servidor (`/api/save-history/:slot`).

## Desarrollo local

```bash
cd server && npm install
npm test          # suite e2e completa (auth, saves, economía, WS, persistencia)
node src/index.js # http://localhost:3307
```

## Estado del proyecto (honesto)

Implementado y probado (ver `server/test/run-tests.js`, 33/33 ✔):
cuentas seguras, guardado multidispositivo con resolución de conflictos, catálogo
procedural ≥500 mapas configurable hasta 5.000, validación anti-trampas de tiempos,
economía autoritativa en servidor, amigos, editor/validación de mapas de usuario,
eventos/temporadas, salas multijugador WS (carreras con checkpoints validados, chat,
batallas con daño autoritativo), modo historia de 8 capítulos, garaje/base/nave,
pantalla dividida local, físicas de coche/barco/nave/personaje y combate con sables.

En curso / pendiente de más iteración: ampliación del catálogo hacia 5.000 mapas con
plantillas aún más diversas, torneos y espectadores, repeticiones, Gamepad API avanzada,
más capítulos de historia y contenido narrativo por mundo.
