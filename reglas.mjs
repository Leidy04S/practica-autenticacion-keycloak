export function notaValida(valor) {
  return typeof valor === 'string' && /^\d{1,2}(\.\d{1,2})?$/.test(valor) && Number(valor) <= 20
}

export function permiso(usuario, rol) {
  if (!usuario) return 401
  return !rol || usuario.roles.includes(rol) ? 200 : 403
}

export function csrfValido(esperado, recibido) {
  return Boolean(esperado) && esperado === recibido
}
