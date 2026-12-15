# Runbook de produccion

Esta es la ruta de despliegue para una VM con Docker, Cloudflare Tunnel y
MinIO. El `DEPLOYMENT.md` anterior conserva la guia historica de proveedores
gestionados y no debe usarse para esta arquitectura.

## Primera instalacion

1. Instalar Docker Engine y Compose v2 en la VM.
2. Clonar el repositorio en `/opt/academia`.
3. Crear `deploy/.env.production` y `deploy/.env.tunnel` desde sus ejemplos y
   guardar secretos reales.
4. Crear el tunel remoto en Cloudflare y configurar sus rutas. Ver
   `deploy/CLOUDFLARE_TUNNEL.md`.
5. Validar la configuracion sin levantar servicios:

   ```bash
   set -a; . deploy/.env.tunnel; set +a
   bash scripts/preflight-production.sh
   docker compose --env-file deploy/.env.production \
     -f docker-compose.yml -f compose.production.yaml config --quiet
   ```

   En una maquina Windows puede ejecutarse también
   `scripts/preflight-production.ps1`; debe validar `STORAGE_PROVIDER=minio`,
   jobs `inline` y una `INITIAL_ADMIN_PASSWORD` única. Nunca uses la contraseña
   de desarrollo.

6. Construir las imágenes comunitarias de MinIO y `mc` desde los commits
   oficiales fijados en `compose.production.yaml`. MinIO ya no publica una
   imagen comunitaria precompilada accesible anónimamente:

   ```bash
   docker compose --env-file deploy/.env.production \
     --env-file deploy/.env.tunnel \
     -f docker-compose.yml -f compose.production.yaml build minio minio-init
   ```

7. Crear el volumen de PostgreSQL si es una VM nueva y levantar los servicios:

   ```bash
   set -a; . deploy/.env.tunnel; set +a
   docker volume create database_academia_virtual_data
  docker compose --env-file deploy/.env.production \
    -f docker-compose.yml -f compose.production.yaml up -d db minio minio-init clamav
   ```

8. Hacer backup de la base de datos y aplicar las migraciones. Este paso debe
   ejecutarse antes de arrancar el backend:

   ```bash
   set -a; . deploy/.env.production; . deploy/.env.tunnel; set +a
   docker compose --env-file deploy/.env.production \
     -f docker-compose.yml -f compose.production.yaml run --rm -e DIRECT_URL backend \
     npx prisma migrate deploy --schema=../database/prisma/schema.prisma
   ```

   Después de la primera migración, preparar el rol PostgreSQL del backend con
   el procedimiento de abajo antes de ejecutar el paso 9.

9. En la primera instalacion, crear los roles y el administrador inicial. El
   comando es idempotente, pero no debe formar parte de cada despliegue. La
   contrasena se toma de `INITIAL_ADMIN_PASSWORD` y nunca se muestra en logs:

   ```bash
   docker compose --env-file deploy/.env.production \
     -f docker-compose.yml -f compose.production.yaml run --rm backend \
     npx ts-node ../database/prisma/seed.ts
   ```

   Despues del primer ingreso, cambiar la contrasena y activar 2FA para cada
   cuenta ADMIN.

10. Hacer backup de la base de datos y migrar los archivos existentes. El
   migrador no elimina los archivos originales:

   ```bash
   docker compose --env-file deploy/.env.production \
     -f docker-compose.yml -f compose.production.yaml build backend
   docker compose --env-file deploy/.env.production \
     -f docker-compose.yml -f compose.production.yaml run --rm \
     -e MIGRATION_DRY_RUN=true backend npm run storage:migrate-minio
   ```

   Revisar la simulación: no continuar si `missing` es mayor que cero.
   Después del respaldo y con las escrituras detenidas, repetir sin
   `-e MIGRATION_DRY_RUN=true`. El migrador incluye comprobantes actuales,
   comprobantes del historial de cuotas y revisiones de entregas; conserva
   los originales y evita sobrescribir referencias que cambiaron mientras se migraba.

11. Levantar la aplicacion:

   ```bash
   docker compose --env-file deploy/.env.production \
     -f docker-compose.yml -f compose.production.yaml up -d --wait --wait-timeout 180 backend frontend cloudflared
   ```

La arquitectura productiva inicial es `inline`: el backend ejecuta alertas y
certificados programados. No se levanta `worker` en este despliegue.

### Separar la conexión del backend de las migraciones

En la base `academia_virtual`, entrar a `psql` con el propietario que aplica
las migraciones. Crear el rol de aplicación una sola vez y asignarle una clave
distinta de la del propietario. `\password` solicita la clave sin mostrarla.

```sql
CREATE ROLE academia_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
\password academia_app
```

Aplicar `deploy/grant-runtime-db-role.sql` en esa misma base y como ese mismo
propietario. Los privilegios por defecto cubren las tablas y secuencias de
migraciones futuras. Usar `academia_app` en `DATABASE_URL` y mantener la conexión
del propietario en `DIRECT_URL`. Codificar en la URL los caracteres reservados
de la contraseña. `DATABASE_URL` usa la conexión directa al PostgreSQL de Docker
para los bloqueos de tareas programadas.

En una actualización, verificar la conexión con el rol de aplicación antes de
recrear el backend. Después del arranque, revisar la ruta de disponibilidad y
comprobar una lectura y una escritura normal del campus. El contenedor de
aplicación recibe `DIRECT_URL` vacío. Solo el contenedor temporal de
migraciones lo recibe por medio de `run -e DIRECT_URL`.

### WhatsApp de Admisión

Completar las variables `ADMISSIONS_WHATSAPP_*` del ejemplo de producción con
el identificador del teléfono remitente, el token, una versión de Graph API
habilitada para la cuenta y el nombre e idioma de la plantilla aprobada. La
plantilla debe aceptar dos campos en el cuerpo, para el título del aviso y el
enlace al campus. El número de destino configurado en el ejemplo es
`+51 914 067 799`. Verificar la configuración en **Sistema → WhatsApp de Admisión**.

## Actualizaciones

El workflow `.github/workflows/cd.yml` despliega despues de que el CI de `main`
termine correctamente. Usa un runner self-hosted instalado en la misma VM;
por eso no requiere exponer SSH hacia Internet. Antes de activarlo:

1. En GitHub, agregar un runner self-hosted para el repositorio con las
   etiquetas `self-hosted`, `linux`, `x64` y `production`.
2. Ejecutar el servicio del runner con un usuario que tenga acceso al checkout
   de `/opt/academia`, al archivo `deploy/.env.tunnel` y al socket de Docker.
3. Crear el environment protegido `production` y configurar únicamente:

   - Variable: `DEPLOY_PATH=/opt/academia`.

La VM debe tener ya creados `deploy/.env.production` y
`deploy/.env.tunnel`. El workflow hace backup, actualiza el checkout,
reconstruye backend/frontend, ejecuta migraciones y comprueba el estado de
Compose.

Mantener el repositorio privado y exigir aprobación del environment de
producción. Un runner self-hosted no debe aceptar trabajos de pull requests o
forks no confiables.

## Backups y rollback

- Ejecutar `scripts/backup-database.ps1` o su equivalente Linux antes de cada
  migración.
- Ejecutar `bash scripts/backup-minio.sh` periódicamente y verificarlo con
  `bash scripts/verify-minio-backup.sh`.
- Copiar backups de PostgreSQL y MinIO fuera de la VM.
- No borrar el volumen anterior hasta validar la migracion.
- Las migraciones Prisma deben ser compatibles hacia atras para permitir
  volver a la imagen anterior.
- Conservar al menos las dos ultimas imagenes o commits desplegados.

### Ensayo de recuperación

Al menos una vez por trimestre y después de cambios relevantes, restaurar una
copia reciente de PostgreSQL y de MinIO en una instalación aislada de pruebas,
con credenciales y almacenamiento diferentes de producción. Nunca apuntar el
ensayo a los volúmenes productivos.

1. Registrar la fecha de las copias, su ubicación, el responsable y la hora de
   inicio. Verificar que pertenecen a un período compatible.
2. Restaurar la base en una instancia PostgreSQL de pruebas y los buckets en
   un MinIO de pruebas. Mantener deshabilitados pagos, correo y trabajos
   programados para evitar operaciones externas.
3. Comprobar migraciones, acceso de prueba, matrícula, consulta de pagos y
   descarga de archivos de prueba con permisos adecuados. Comparar cantidades
   y fechas representativas con los registros de la copia.
4. Registrar la hora de finalización, el resultado, los errores y las acciones
   pendientes en el registro operativo protegido de la organización. La fecha
   del último ensayo exitoso debe quedar accesible al equipo responsable.

La comprobación de estructura de `verify-minio-backup.sh` no sustituye una
restauración real. Si falla cualquier paso, conservar las copias originales y
resolver el problema antes de declarar que la recuperación ha sido exitosa.
