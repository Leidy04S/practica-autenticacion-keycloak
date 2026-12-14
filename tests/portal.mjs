import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
const { chromium } = createRequire(import.meta.url)('playwright')
const { users } = JSON.parse(await readFile('keycloak/academia-realm.json', 'utf8'))
const baseURL = 'http://localhost:3000'
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL })
try {
  const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(15000)
  const fotos = new Map()
  async function captura(nombre) {
    await page.evaluate(() => document.fonts.ready)
    fotos.set(nombre, await page.screenshot({ fullPage: true }))
  }
  async function formulario() {
    await page.locator('#username').waitFor()
    assert.equal(new URL(page.url()).origin, 'http://localhost:8080')
    assert.equal(new URL(page.url()).searchParams.get('code_challenge_method'), 'S256')
  }
  async function ingresar(rol, destino = '/perfil') {
    const cuenta = users.find(u => u.username === rol)
    await formulario()
    await page.fill('#username', rol)
    await page.fill('#password', cuenta.credentials[0].value)
    await page.click('#kc-login')
    await page.waitForURL(baseURL + destino)
  }
  async function salir() {
    await page.getByText('Cerrar sesión', { exact: true }).click()
    await page.waitForURL(baseURL + '/salida')
    await page.getByText('Sesión cerrada', { exact: true }).waitFor()
    assert.ok(!(await page.context().cookies(baseURL)).some(c => c.name === 'academia.sid'))
  }
  async function denegado(path) {
    assert.equal((await page.goto(path)).status(), 403)
    await page.getByRole('heading', { name: /Acceso denegado/ }).waitFor()
  }
  await page.goto('/')
  await captura('Inicio')
  await page.getByText('Iniciar sesión').click()
  await formulario()
  await captura('Keycloak')
  await ingresar('estudiante')
  await page.getByText('estudiante@example.org').waitFor()
  await captura('Perfil')
  await denegado('/gestion')
  await captura('403')
  await salir()
  await captura('Salida')
  await page.goto('/gestion')
  await ingresar('docente', '/gestion')
  const csrf = await page.locator('.registro input[name=csrf]').inputValue()
  for (const [form, status] of [[{ nota:'15' },403],[{ csrf, nota:'21' },422]]) {
    const respuesta = await page.request.post('/gestion', { form: { actividad:'Prueba', ...form } })
    assert.equal(respuesta.status(), status)
  }
  const actividad = 'Práctica OIDC ' + Date.now().toString().slice(-5)
  await page.fill('[name=actividad]', actividad)
  await page.fill('[name=nota]', '19.5')
  await page.getByText('Registrar nota').click()
  await page.getByText('Nota registrada para Ana Ríos.').waitFor()
  await captura('Docente')
  await denegado('/calificaciones')
  await salir()
  await page.goto('/calificaciones')
  await ingresar('estudiante', '/calificaciones')
  await page.locator('tr').filter({ hasText: actividad }).getByText('19.50').waitFor()
  await captura('Calificaciones')
  await page.setViewportSize({ width: 375, height: 812 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await captura('Movil')
  await salir()
  await page.goto('/perfil')
  await formulario()
  await mkdir('docs/capturas', { recursive: true })
  const enlaces = []
  for (const [nombre, imagen] of fotos) {
    const ruta = 'docs/capturas/' + nombre + '.png'
    await writeFile(ruta, imagen)
    enlaces.push('![' + nombre + '](' + ruta + ')')
  }
  const texto = await readFile('README.md', 'utf8')
  await writeFile('README.md', texto.replace(/<!-- fotos -->[\s\S]*?<!-- fin -->/,
    '<!-- fotos -->\n' + enlaces.join('\n\n') + '\n<!-- fin -->'))
  console.log('Recorrido completo. Capturas guardadas y README actualizado.')
} finally {
  await browser.close()
}
