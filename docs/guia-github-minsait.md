# Guía de Gobernanza GitHub y Flujo de Trabajo · Pliego (Minsait)

Guía operativa concisa para trabajar sobre el repositorio **`https://github.com/aminelalam/Data-Anonymizer`** desde Windows utilizando **MinGit** (`%LOCALAPPDATA%\Programs\MinGit\cmd\git.exe`), separar la identidad corporativa de Minsait por repositorio y gestionar el acceso de colaboradores.

---

## 1. Estado actual verificado en el equipo local

- **Workspace:** `c:\Users\aealam\Downloads\Ofuscador`
- **Binario MinGit verificado:** `$env:LOCALAPPDATA\Programs\MinGit\cmd\git.exe` (`git version 2.56.1.windows.2`)
- **Remoto actual (`origin`):** `https://github.com/aminelalam/Data-Anonymizer.git`
- **Rama base actual:** `main` (commit inicial `c16e193`)

> **Datos pendientes de confirmación antes del primer commit/push:**
> 1. **Correo corporativo de Minsait** (`<TU_CORREO_CORPORATIVO@minsait.com>`) y nombre de autor corporativo (`<TU_NOMBRE_MINSAIT>`).
> 2. **Usuario exacto de GitHub de Arnau** (`<USUARIO_GITHUB_ARNAU>`) para enviar la invitación de colaborador.
>
> *No ejecutes `git commit` ni `git push` hasta confirmar y sustituir estos valores reales.*

---

## 2. Configurar autor corporativo Minsait (solo en este repositorio)

Esta configuración escribe únicamente en `.git/config` del proyecto Pliego y **no modifica** tu configuración global (`~/.gitconfig`).

### En Windows PowerShell

```powershell
Set-Location 'c:\Users\aealam\Downloads\Ofuscador'
$git = Join-Path $env:LOCALAPPDATA 'Programs\MinGit\cmd\git.exe'

# 1. Configurar nombre y correo corporativo de Minsait a nivel local del repo
& $git config --local user.name "<TU_NOMBRE_MINSAIT>"
& $git config --local user.email "<TU_CORREO_CORPORATIVO@minsait.com>"

# 2. Verificar que el autor local quedó aplicado correctamente
& $git config --local --list
```

### En Símbolo del sistema (CMD)

```cmd
cd /d c:\Users\aealam\Downloads\Ofuscador
"%LOCALAPPDATA%\Programs\MinGit\cmd\git.exe" config --local user.name "<TU_NOMBRE_MINSAIT>"
"%LOCALAPPDATA%\Programs\MinGit\cmd\git.exe" config --local user.email "<TU_CORREO_CORPORATIVO@minsait.com>"
"%LOCALAPPDATA%\Programs\MinGit\cmd\git.exe" config --local --list
```

> **Consejo para GitHub:** asegúrate de tener añadido `<TU_CORREO_CORPORATIVO@minsait.com>` en **GitHub → Settings → Emails** (verificado) para que tus commits aparezcan correctamente vinculados a tu perfil y autoría.

---

## 3. Flujo de ramas, commits y Pull Requests

### 3.1 Crear una rama de trabajo desde `main`

Nunca trabajes directamente sobre `main`. Crea siempre una rama descriptiva siguiendo el prefijo correspondiente:

- `feat/<descripcion-corta>` — nuevas funcionalidades (ej. `feat/modo-rapido-sin-mapeo`, `feat/soporte-pptx`)
- `docs/<descripcion-corta>` — documentación funcional, arquitectura o Word (ej. `docs/fase1-funcional-y-trazabilidad`)
- `fix/<descripcion-corta>` — corrección de errores (ej. `fix/restauracion-xlsx-decimales`)
- `chore/<descripcion-corta>` — dependencias, scripts, CI/Azure (ej. `chore/azure-static-webapp-config`)

Comandos en PowerShell con MinGit:

```powershell
Set-Location 'c:\Users\aealam\Downloads\Ofuscador'
$git = Join-Path $env:LOCALAPPDATA 'Programs\MinGit\cmd\git.exe'

# Sincronizar referencia remota
& $git fetch origin

# Crear y cambiar a la rama de trabajo (ejemplo Fase 1)
& $git checkout -b docs/fase1-funcional-y-trazabilidad

# Revisar archivos modificados o nuevos
& $git status -sb
```

### 3.2 Convención de commits (Conventional Commits)

Formato recomendado:

```text
<tipo>(<ámbito>): <descripción clara en imperativo>
```

Ejemplos válidos:
- `docs(funcional): añadir documento funcional y guía GitHub Minsait`
- `docs(trazabilidad): generar Word de trazabilidad de arquitectura y código`
- `feat(adapters): añadir lectura inicial de diapositivas PPTX`
- `fix(ooxml): preservar formato numérico en celdas escaladas`

### 3.3 Comprobar autor antes de hacer push

```powershell
# Añadir archivos de forma explícita (evitar git add . a ciegas)
& $git add docs/documento-funcional-pliego.md docs/guia-github-minsait.md scripts/generar-docs-word.py docs/Documento-Funcional-Pliego.docx docs/Trazabilidad-Codigo-y-Arquitectura-Pliego.docx

# Crear commit
& $git commit -m "docs(fase1): añadir documento funcional, guía GitHub y generador Word de trazabilidad"

# Verificar autor y correo del último commit ANTES de subirlo
& $git log -1 --format="%h | %an <%ae> | %s"

# Subir la rama al remoto y configurar tracking
& $git push -u origin docs/fase1-funcional-y-trazabilidad
```

### 3.4 Checklist de Pull Request hacia `main`

1. Abrir PR en `https://github.com/aminelalam/Data-Anonymizer/pulls` comparando tu rama contra `main`.
2. Incluir resumen de cambios, requisitos afectados (RF/RT) y evidencia de pruebas (`npm run test`, `npm run build`, `npm run e2e` cuando aplique código).
3. Si hubo cambios en `src/` o `tests/`, regenerar los documentos Word con `python scripts/generar-docs-word.py` antes de cerrar el PR.
4. Solicitar revisión del compañero (Arnau / propietario del repo) antes de hacer merge (`Squash and merge` recomendado).

---

## 4. Checklist para dar acceso de colaborador a Arnau en GitHub

Repositorio: **`https://github.com/aminelalam/Data-Anonymizer`**

### Paso 1 · Confirmación previa (obligatoria)
- [ ] Confirmar con Arnau su **nombre de usuario exacto de GitHub** (`@<USUARIO_GITHUB_ARNAU>`) o el correo asociado a su cuenta de GitHub.

### Paso 2 · Enviar invitación (propietario del repositorio)
- [ ] Acceder a `https://github.com/aminelalam/Data-Anonymizer` con la cuenta propietaria (`aminelalam`).
- [ ] Ir a la pestaña **Settings** (Configuración del repositorio).
- [ ] En el menú lateral izquierdo (*Access*), entrar en **Collaborators** (o **Collaborators and teams** si se transfiere a una organización).
- [ ] Hacer clic en **Add people** (si GitHub solicita confirmación de contraseña/2FA, completarla).
- [ ] Buscar `@<USUARIO_GITHUB_ARNAU>`, comprobar que el avatar y usuario coinciden exactamente y hacer clic en **Add <usuario> to this repository**.
  - *Nota:* en repositorios personales de GitHub, los colaboradores invitados reciben permiso de escritura (**Write**: clonar, crear ramas, hacer push a ramas y abrir/revisar PRs). Si en el futuro el repositorio se migra a una organización Minsait, asignar rol **Write** o **Maintain** según corresponda.

### Paso 3 · Aceptación y configuración local por parte de Arnau
- [ ] Arnau acepta la invitación desde el correo de GitHub o desde `https://github.com/aminelalam/Data-Anonymizer/invitations`.
- [ ] Arnau clona el repositorio y configura su identidad corporativa local con `git config --local user.name` y `git config --local user.email`.
- [ ] Arnau crea una rama de prueba/trabajo (por ejemplo `feat/...` o `docs/...`) y verifica `git push -u origin <rama>`.

### Paso 4 · Protección recomendada de la rama `main` (gobernanza mínima)
- [ ] En **Settings → Branches** (o **Rules → Rulesets**), añadir regla para `main`:
  - Requerir **Pull Request** antes de fusionar (evitar `push` directo a `main`).
  - Exigir al menos **1 aprobación** de revisión cuando haya dos o más colaboradores activos.
  - Bloquear borrado de rama (`main`) y `force push`.
