import test from 'node:test'
import assert from 'node:assert/strict'
import { notaValida, permiso, csrfValido } from '../reglas.mjs'
import { readFileSync } from 'node:fs'

test('Una visita anónima requiere autenticación', () => assert.equal(permiso(null), 401))
const realm = JSON.parse(readFileSync('keycloak/academia-realm.json'))
for (const cuenta of realm.users) {
  test('Permisos del perfil ' + cuenta.username, () => {
    const usuario = { roles: cuenta.realmRoles }
    assert.equal(permiso(usuario), 200)
    for (const rol of ['estudiante','docente'])
      assert.equal(permiso(usuario, rol), cuenta.username === rol ? 200 : 403)
  })
}
test('Límites y formato de las notas', () => {
  for (const n of ['0','20','11.25']) assert.ok(notaValida(n))
  for (const n of ['', ' ', '-1','20.01','4.123','1e1',null,['5']]) assert.ok(!notaValida(n))
})
test('CSRF requiere coincidencia y valor presente', () => {
  assert.ok(csrfValido('abc','abc'))
  assert.ok(!csrfValido('abc','xyz'))
  assert.ok(!csrfValido(undefined,undefined))
})
