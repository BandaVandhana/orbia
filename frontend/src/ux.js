// App-wide behaviour: confirmations, inline form errors and an offline notice.

function ask(message, label) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.className = 'confirm'
    dialog.setAttribute('aria-labelledby', 'confirm-text')
    dialog.innerHTML = '<p id="confirm-text"></p><form method="dialog" class="row"><button value="no" autofocus>Keep it</button><button value="yes" class="go"></button></form>'
    dialog.querySelector('p').textContent = message
    dialog.querySelector('.go').textContent = label
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'yes') })
    document.body.append(dialog)
    dialog.showModal()
  })
}

// Any button with data-confirm="question" asks first.
document.addEventListener('click', async (event) => {
  const button = event.target.closest?.('button[data-confirm]')
  if (!button) return
  if (button.dataset.confirmed) { delete button.dataset.confirmed; return }
  event.preventDefault()
  event.stopPropagation()
  if (button.form && !button.form.reportValidity()) return
  if (await ask(button.dataset.confirm, button.textContent.trim()) && button.isConnected) {
    button.dataset.confirmed = 'yes'
    button.click()
  }
}, true)

function clear(field) {
  field.removeAttribute('aria-invalid')
  field.removeAttribute('aria-describedby')
  field.nextElementSibling?.classList.contains('field-error') && field.nextElementSibling.remove()
}

let nextId = 0
document.addEventListener('invalid', (event) => {
  const field = event.target
  event.preventDefault()
  clear(field)
  const note = document.createElement('small')
  note.className = 'field-error'
  note.id = `field-error-${nextId += 1}`
  note.textContent = field.validity.patternMismatch && field.title ? field.title : field.validationMessage
  field.setAttribute('aria-invalid', 'true')
  field.setAttribute('aria-describedby', note.id)
  field.after(note)
  if (field.form?.querySelector('[aria-invalid="true"]') === field) field.focus()
}, true)
document.addEventListener('input', (event) => event.target.getAttribute?.('aria-invalid') && clear(event.target))

function connection() {
  document.querySelector('.offline')?.remove()
  if (navigator.onLine) return
  const banner = document.createElement('div')
  banner.className = 'offline'
  banner.setAttribute('role', 'alert')
  banner.textContent = 'You’re offline. Changes won’t save until you reconnect.'
  document.body.append(banner)
}
window.addEventListener('online', connection)
window.addEventListener('offline', connection)