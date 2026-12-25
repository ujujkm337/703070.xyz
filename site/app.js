const state = {
  domains: [],
  filter: 'all',
  query: '',
}

const grid = document.getElementById('grid')
const noResults = document.getElementById('no-results')
const searchInput = document.getElementById('search')
const filtersEl = document.getElementById('filters')

const STATUS_LABEL = {
  online: 'Онлайн',
  warn: 'Отвечает с ошибкой',
  offline: 'Не отвечает',
}

const filterOptions = [
  { id: 'all', label: 'Все' },
  { id: 'online', label: 'Онлайн' },
  { id: 'offline', label: 'Недоступны' },
]

function timeAgo(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const diff = Date.now() - date.getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'только что'
  if (mins < 60) return `${mins} мин назад`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} ч назад`
  const days = Math.floor(hours / 24)
  return `${days} дн назад`
}

function buildFilters() {
  filtersEl.textContent = ''
  filterOptions.forEach(({ id, label }) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = label
    btn.dataset.filter = id
    btn.className = state.filter === id ? 'active' : ''
    btn.addEventListener('click', () => {
      state.filter = id
      buildFilters()
      render()
    })
    filtersEl.appendChild(btn)
  })
}

function createCard(item) {
  const a = document.createElement('a')
  a.className = 'card'
  a.href = item.url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  a.dataset.status = item.status

  const top = document.createElement('div')
  top.className = 'card-top'

  const icon = document.createElement('span')
  icon.className = 'card-icon'
  icon.textContent = item.icon || item.host.slice(0, 2).toUpperCase()

  const heading = document.createElement('div')
  const title = document.createElement('div')
  title.className = 'card-title'
  title.textContent = item.title || item.host

  const host = document.createElement('div')
  host.className = 'card-host'
  host.textContent = item.host

  heading.appendChild(title)
  heading.appendChild(host)
  top.appendChild(icon)
  top.appendChild(heading)

  const desc = document.createElement('p')
  desc.className = 'card-desc'
  desc.textContent = item.description || ''

  a.appendChild(top)
  a.appendChild(desc)

  if (Array.isArray(item.tags) && item.tags.length > 0) {
    const tags = document.createElement('div')
    tags.className = 'tag-row'
    item.tags.slice(0, 4).forEach((tag) => {
      const span = document.createElement('span')
      span.className = 'tag'
      span.textContent = tag
      tags.appendChild(span)
    })
    a.appendChild(tags)
  }

  const foot = document.createElement('div')
  foot.className = 'card-foot'

  const status = document.createElement('span')
  status.className = `status status-${item.status}`
  const dot = document.createElement('span')
  dot.className = 'status-dot'
  const statusText = document.createElement('span')
  const code = item.httpStatus ? ` · ${item.httpStatus}` : ''
  statusText.textContent = `${STATUS_LABEL[item.status] || item.status}${code}`
  status.appendChild(dot)
  status.appendChild(statusText)

  const meta = document.createElement('span')
  meta.className = 'card-meta'
  meta.textContent = item.latencyMs ? `${item.latencyMs} ms` : item.target || ''

  foot.appendChild(status)
  foot.appendChild(meta)

  a.appendChild(foot)
  return a
}

function render() {
  const query = state.query.trim().toLowerCase()
  const filtered = state.domains.filter((item) => {
    if (state.filter === 'online' && item.status !== 'online') return false
    if (state.filter === 'offline' && item.status === 'online') return false
    if (!query) return true
    const haystack = [
      item.host,
      item.title,
      item.description,
      ...(item.tags || []),
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(query)
  })

  grid.textContent = ''
  filtered.forEach((item) => grid.appendChild(createCard(item)))
  noResults.classList.toggle('hidden', filtered.length > 0)
  grid.classList.toggle('hidden', filtered.length === 0)
}

function updateStats(data) {
  document.getElementById('stat-total').textContent = data.count ?? data.domains.length
  document.getElementById('stat-online').textContent = data.online ?? 0
  const updated = data.generatedAt ? new Date(data.generatedAt) : null
  const formatted = updated && !Number.isNaN(updated.getTime())
    ? updated.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '—'
  document.getElementById('stat-updated').textContent = formatted
  document.getElementById('footer-updated').textContent = updated ? timeAgo(data.generatedAt) : '—'
}

async function load() {
  try {
    const res = await fetch(`subdomains.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    state.domains = Array.isArray(data.domains) ? data.domains : []
    grid.classList.remove('hidden')
    updateStats(data)
    render()
  } catch (err) {
    grid.classList.remove('hidden')
    grid.textContent = ''
    const failed = document.createElement('div')
    failed.className = 'empty'
    failed.textContent = 'Не удалось загрузить список сервисов. Попробуй обновить страницу чуть позже.'
    grid.appendChild(failed)
    console.error(err)
  }
}

buildFilters()
searchInput.addEventListener('input', (e) => {
  state.query = e.target.value
  render()
})
document.getElementById('year').textContent = new Date().getFullYear()
load()
