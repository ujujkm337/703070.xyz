const grid = document.getElementById('grid')
const headerTag = document.getElementById('header-tag')
const heroMeta = document.getElementById('hero-meta')
const footerUpdated = document.getElementById('footer-updated')

function timeAgo(iso) {
  if (!iso) return 'ОБНОВЛЕНО АВТОМАТИЧЕСКИ'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'ОБНОВЛЕНО АВТОМАТИЧЕСКИ'
  const mins = Math.floor((Date.now() - date.getTime()) / 60000)
  if (mins < 1) return 'ОБНОВЛЕНО ТОЛЬКО ЧТО'
  if (mins < 60) return `ОБНОВЛЕНО ${mins} МИН НАЗАД`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `ОБНОВЛЕНО ${hours} Ч НАЗАД`
  const days = Math.floor(hours / 24)
  return `ОБНОВЛЕНО ${days} ДН НАЗАД`
}

function plural(n, one, few, many) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function createCard(item, index, total) {
  const a = document.createElement('a')
  a.className = 'card'
  a.href = item.url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'

  const top = document.createElement('div')
  top.className = 'top'

  const num = document.createElement('span')
  num.className = 'index'
  num.textContent = `${pad(index + 1)} / ${pad(total)}`

  const badge = document.createElement('span')
  badge.className = 'badge'
  badge.textContent = item.icon || item.badge || '•'

  top.appendChild(num)
  top.appendChild(badge)

  const title = document.createElement('h2')
  title.textContent = item.title || item.name || item.host

  const host = document.createElement('div')
  host.className = 'host'
  host.textContent = item.host

  const desc = document.createElement('p')
  desc.textContent = item.description || item.desc || ''

  const status = document.createElement('div')
  status.className = 'status'

  const ok = document.createElement('span')
  ok.className = 'ok'
  ok.textContent = `200 OK`

  const ms = document.createElement('span')
  ms.textContent = item.latencyMs ? `${item.latencyMs} ms ↗` : 'ОТКРЫТЬ ↗'

  status.appendChild(ok)
  status.appendChild(ms)

  a.appendChild(top)
  a.appendChild(title)
  a.appendChild(host)
  a.appendChild(desc)
  a.appendChild(status)
  return a
}

function render(data) {
  const domains = Array.isArray(data.domains) ? data.domains : []
  const total = domains.length

  headerTag.textContent = total > 0
    ? `ПОРТФОЛИО / ${pad(total)} ${plural(total, 'СЕРВИС', 'СЕРВИСА', 'СЕРВИСОВ')}`
    : 'ПОРТФОЛИО'
  heroMeta.textContent = total > 0
    ? `${total} ${plural(total, 'сайт', 'сайта', 'сайтов')} · все отвечают 200`
    : 'Пока нет активных сервисов'
  footerUpdated.textContent = timeAgo(data.generatedAt)

  grid.textContent = ''
  if (total === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty'
    empty.textContent = 'Сейчас нет сервисов, отвечающих HTTP 200. Список обновляется автоматически.'
    grid.appendChild(empty)
    return
  }

  domains.forEach((item, index) => {
    grid.appendChild(createCard(item, index, total))
  })
}

async function load() {
  try {
    const res = await fetch(`subdomains.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    render(data)
  } catch (err) {
    headerTag.textContent = 'ПОРТФОЛИО'
    heroMeta.textContent = 'Не удалось загрузить данные'
    grid.textContent = ''
    const empty = document.createElement('div')
    empty.className = 'empty'
    empty.textContent = 'Не удалось загрузить список сервисов. Попробуй обновить страницу чуть позже.'
    grid.appendChild(empty)
    console.error(err)
  }
}

document.getElementById('year').textContent = new Date().getFullYear()
load()
