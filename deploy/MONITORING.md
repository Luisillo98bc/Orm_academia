# Monitoreo de produccion

El Compose productivo rota los logs de Docker con `json-file`, hasta 10 MB por
archivo y cinco archivos por contenedor. El script
`scripts/monitor-production.sh` comprueba:

- PostgreSQL, MinIO, backend y frontend en estado `healthy`.
- ClamAV en estado `running`; el backend rechaza cargas si el antivirus no responde.
- Cloudflare Tunnel en estado `running`.
- `minio-init` finalizado con codigo 0.
- Uso del disco configurado en `MONITOR_DISK_PATH`.

## Prueba manual

Desde la raiz del repositorio:

```bash
chmod +x scripts/monitor-production.sh
./scripts/monitor-production.sh
```

El resultado exitoso es una linea `OK`. Un fallo devuelve codigo distinto de
cero para que cron, systemd o un monitor externo genere una alerta.

## Ejecucion cada cinco minutos

En la VM, agregar al crontab del usuario que administra Docker:

```cron
*/5 * * * * cd /opt/academia && /opt/academia/scripts/monitor-production.sh >> /var/log/academia-monitor.log 2>&1
```

Instalar también la política de rotación del log del monitor:

```bash
sudo install -m 0644 deploy/academia-monitor.logrotate /etc/logrotate.d/academia-monitor
sudo logrotate -d /etc/logrotate.d/academia-monitor
```

La política conserva ocho rotaciones semanales y comprime las anteriores.

Para recibir alertas, configurar en `deploy/.env.production` un
`MONITOR_ALERT_WEBHOOK_URL` compatible con payloads JSON `{ "text": "..." }` (o webhook de Discord).
No guardar ese webhook en Git.

## Monitoreo en Windows (Tarea Programada)

El script `scripts/monitor-production.ps1` verifica cada 5 minutos:

- Contenedores `db`, `minio`, `clamav`, `backend`, `frontend` (`healthy`) y `cloudflared` (`running`).
- Disponibilidad pública real de `https://valtekia.com/api/v1/health`.
- Espacio libre en disco (alerta si supera `DISK_ALERT_PERCENT`, por defecto `85%`).
- Envía alertas por **correo SMTP** automáticamente (usando `MAIL_*` y `MONITOR_ALERT_EMAIL` o `INITIAL_ADMIN_EMAIL` de `deploy/.env.production`) y/o por **webhook** (`MONITOR_ALERT_WEBHOOK_URL`), con deduplicación (avisa al caer, repite máximo cada 60 min y avisa al recuperarse).

Prueba manual del chequeo:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\monitor-production.ps1
```

Prueba manual de alerta (envía un correo/webhook de prueba):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\monitor-production.ps1 -TestAlert
```

## Monitor externo 24/7 (obligatorio para caídas de luz o internet)

Un script local no puede avisar si se apaga la PC o se corta el internet. Configura **UptimeRobot** (plan gratuito) o **Better Stack** apuntando desde fuera a:

1. **Monitor 1 (API + Base de datos + Túnel):**
   - Tipo: `HTTP(s) - Keyword`
   - URL: `https://valtekia.com/api/v1/health`
   - Keyword esperada: `"database":"up"`
   - Intervalo: cada 5 minutos
2. **Monitor 2 (Portada Web):**
   - Tipo: `HTTP(s)`
   - URL: `https://valtekia.com/`
   - Intervalo: cada 5 minutos
3. **Alert Contacts:** agrega tu correo electrónico (y opcionalmente Telegram o Discord).

Revisiones útiles:

```bash
docker system df
docker compose --env-file deploy/.env.production \
  --env-file deploy/.env.tunnel \
  -f docker-compose.yml -f compose.production.yaml logs --tail=100 backend cloudflared
```
