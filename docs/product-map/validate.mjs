import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const base = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(base, '../..')
const local = name => path.join(base, name)
const read = name => fs.readFileSync(local(name), 'utf8')
const schema = JSON.parse(read('catalog.schema.json'))
function requireThat(ok, message) {
  if (!ok) throw new Error(message)
}

const anchorsByFile = new Map()
function requirementAnchors(file) {
  if (anchorsByFile.has(file)) return anchorsByFile.get(file)
  const ids = new Set()
  const slugs = new Set()
  let fence
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (fence) {
      if (fence.test(line)) fence = undefined
      continue
    }
    const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      fence = new RegExp('^ {0,3}' + marker[0] + '{' + marker.length + ',}\\s*$')
      continue
    }
    const visible = line.replace(/\x60+([^\x60]*)\x60+/g, (_, code) => code.replaceAll('<', ''))
    for (const match of visible.matchAll(/<[a-z][^<>]*?\sid\s*=\s*(["'])(.*?)\1/gi)) ids.add(match[2])
    const heading = /^ {0,3}#{1,6}\s+(.+)$/.exec(visible)
    if (!heading) continue
    const base = heading[1].replace(/\s+#+\s*$/, '').replace(/<[^>]+>/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').replaceAll(' ', '-')
    let slug = base
    for (let i = 1; slugs.has(slug); i++) slug = base + '-' + i
    slugs.add(slug)
  }
  const anchors = new Set([...ids, ...slugs])
  anchorsByFile.set(file, anchors)
  return anchors
}

function validateFile(value, at) {
  const [name, fragment, extra] = value.split('#')
  const file = path.resolve(root, name)
  requireThat(name && !path.isAbsolute(name) && !name.includes('\\') &&
    !name.split('/').includes('..') && extra === undefined && fragment !== '' &&
    fs.existsSync(file) && fs.realpathSync(file).startsWith(root + path.sep) &&
    fs.statSync(file).isFile(), at + ' 本地文件引用无效 ' + value)
  const lines = /^L(\d+)(?:-L(\d+))?$/.exec(fragment)
  if (lines) {
    const start = Number(lines[1])
    const end = Number(lines[2] ?? start)
    const count = fs.readFileSync(file, 'utf8').replace(/\n$/, '').split('\n').length
    requireThat(start > 0 && start <= end && end <= count, at + ' 行号越界 ' + value)
  } else if (fragment && at.includes('.requirements[')) {
    requireThat(requirementAnchors(file).has(fragment), at + ' 需求锚点不存在 ' + value)
  }
}

// 只解释本目录 schema 用到的关键字。
function validate(value, rule, at) {
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value
  requireThat(type === rule.type, at + ' 应为 ' + rule.type)
  if (type === 'object') {
    for (const key of rule.required) requireThat(Object.hasOwn(value, key), at + ' 缺少 ' + key)
    for (const [key, child] of Object.entries(value)) {
      requireThat(Object.hasOwn(rule.properties, key), at + ' 未知字段 ' + key)
      validate(child, rule.properties[key], at + '.' + key)
    }
  } else if (type === 'array') {
    requireThat(value.length >= rule.minItems, at + ' 至少需要 ' + rule.minItems + ' 项')
    if (rule.uniqueItems) requireThat(new Set(value).size === value.length, at + ' 编号重复')
    value.forEach((child, i) => validate(child, rule.items,
      at + '[' + i + ']' + (child?.id ? ' ' + child.id : '')))
  } else {
    if (rule.pattern) requireThat(new RegExp(rule.pattern).test(value), at + ' 格式错误 ' + value)
    if (rule.enum) requireThat(rule.enum.includes(value), at + ' 取值错误 ' + value)
    if (rule.format) validateFile(value, at)
  }
}

function list(dir, suffix) {
  if (!fs.existsSync(local(dir))) return []
  requireThat(fs.lstatSync(local(dir)).isDirectory(), dir + ' 应为本地目录')
  return fs.readdirSync(local(dir)).filter(n => n.endsWith(suffix)).sort().map(n => dir + '/' + n)
}

function loadCatalog() {
  const seen = new Map()
  function register(id, file) {
    requireThat(!seen.has(id), id + ' 编号重复，首次出现于 ' + seen.get(id))
    seen.set(id, file)
  }
  const docs = list('catalog', '.json').map(file => {
    try {
      const doc = JSON.parse(read(file))
      validate(doc, schema, doc?.domain ?? '领域')
      register(doc.domain, file)
      requireThat(file === 'catalog/' + doc.domain + '.json', '文件名应为 ' + doc.domain + '.json')
      for (const cap of doc.capabilities) {
        register(cap.id, file)
        requireThat(cap.id.startsWith('CAP-' + doc.domain + '-'), cap.id + ' 领域应为 ' + doc.domain)
        requireThat(!cap.related?.includes(cap.id), cap.id + ' related 禁止自引用')
        const missing = []
        if (!cap.entries.length) missing.push('网页入口')
        if ((cap.kind ?? '业务操作') === '业务操作') {
          if (!cap.mcp.length) missing.push('MCP')
          if (!cap.business.length) missing.push('业务函数')
        }
        requireThat(!missing.length || cap.gaps.length, cap.id + ' 请在 gaps 说明缺少的' + missing.join('、'))
      }
      doc.capabilities.sort((a, b) => a.id < b.id ? -1 : 1)
      return doc
    } catch (error) {
      throw new Error(file + ' ' + error.message)
    }
  })
  const complete = ['CFG', 'CONV', 'MEDIA', 'PROJ', 'SYS', 'TASK'].every(id => seen.has(id))
  for (const doc of docs) {
    for (const cap of doc.capabilities) {
      for (const id of cap.related ?? []) {
        const domain = id.split('-')[1]
        requireThat((!complete && !seen.has(domain)) || seen.has(id), cap.id + ' 相关能力不存在 ' + id)
      }
    }
  }
  return docs
}

const cell = s => String(s).replace(/[\r\n\t]+/g, ' ')
const md = s => cell(s).replace(/[\\|\x60*_[\]<>]/g, '\\$&')
const link = file => '[' + md(file) + '](<../../../' + encodeURI(file).replaceAll('?', '%3F') + '>)'
const entryName = e => e.page + ' / ' + e.control
const describe = (...fields) => fields.filter(Boolean).map(md).join(' · ')

function render(docs) {
  const outputs = new Map()
  const rows = ['tool\taction\tid\tentries']
  const domains = new Set(docs.map(doc => doc.domain))
  function relatedLink(id) {
    const domain = id.split('-')[1]
    return domains.has(domain) ? '[' + id + '](' + domain + '.md#' + id.toLowerCase() + ')' : id
  }
  for (const doc of docs) {
    const page = ['# ' + md(doc.title) + '（' + doc.domain + '）', '',
      '由 validate.mjs 生成，请修改 [领域目录](../catalog/' + doc.domain + '.json)。', '',
      '| 编号 | 操作 | 别名 | 网页入口 | MCP |', '| --- | --- | --- | --- | --- |']
    for (const c of doc.capabilities) {
      page.push('| ' + ['[' + c.id + '](#' + c.id.toLowerCase() + ')', md(c.title),
        (c.aliases ?? []).map(md).join('、'), c.entries.map(e => md(entryName(e))).join('<br>'),
        c.mcp.map(m => describe(m.tool, m.action)).join('<br>')].join(' | ') + ' |')
    }
    for (const c of doc.capabilities) {
      page.push('', '## ' + c.id, '', '### ' + md(c.title), '',
        describe(c.kind ?? '业务操作', c.authority), '', md(c.interaction), '',
        '- 需求 ' + c.requirements.map(link).join('、'))
      for (const e of c.entries) page.push('- 网页 ' + describe(entryName(e), e.condition, e.event, e.api) + ' ' + link(e.file))
      const entries = c.entries.map(entryName).join(';')
      for (const m of c.mcp) {
        page.push('- MCP ' + describe(m.tool, m.action, m.params) + ' ' + link(m.file))
        rows.push([m.tool, m.action ?? '', c.id, entries].map(cell).join('\t'))
      }
      for (const b of c.business) page.push('- 业务 ' + describe(b.function, b.data, b.persistence) + ' ' + link(b.file))
      if (c.related?.length) page.push('- 相关能力 ' + c.related.map(relatedLink).join('、'))
      for (const gap of c.gaps) page.push('- 差异 ' + md(gap))
    }
    outputs.set('pages/' + doc.domain + '.md', page.join('\n') + '\n')
  }
  if (docs.length) outputs.set('mcp-map.tsv', rows.join('\n') + '\n')
  return outputs
}

// 全部暂存成功后再替换，提交中遇到文件系统错误则逆序恢复。
function publish(changes) {
  const stage = fs.mkdtempSync(local('.generate-'))
  const undo = []
  let cleanup = true
  function move(from, to) {
    fs.renameSync(from, to)
    undo.push(() => fs.renameSync(to, from))
  }
  try {
    changes.forEach(({content}, i) => {
      if (content !== undefined) fs.writeFileSync(path.join(stage, 'new' + i), content)
    })
    if (!fs.existsSync(local('pages'))) {
      fs.mkdirSync(local('pages'))
      undo.push(() => fs.rmdirSync(local('pages')))
    }
    changes.forEach(({name, exists, content}, i) => {
      if (exists) move(local(name), path.join(stage, 'old' + i))
      if (content !== undefined) move(path.join(stage, 'new' + i), local(name))
    })
  } catch (error) {
    for (const restore of undo.reverse()) {
      try { restore() } catch (failure) {
        cleanup = false
        console.error('恢复失败，保留备份 ' + stage, failure.message)
      }
    }
    throw error
  } finally {
    if (cleanup) fs.rmSync(stage, {recursive:true, force:true})
  }
}

function main(args) {
  requireThat(!args.length || (args.length === 1 && ['--validate', '--check'].includes(args[0])),
    '用法 node validate.mjs [--validate | --check]')
  const docs = loadCatalog()
  if (args[0] === '--validate') {
    console.log('领域数 ' + docs.length)
    return
  }
  const outputs = render(docs)
  const names = new Set([...list('pages', '.md'), 'mcp-map.tsv', ...outputs.keys()])
  const changes = []
  for (const name of names) {
    const stat = fs.lstatSync(local(name), {throwIfNoEntry:false})
    requireThat(!stat || stat.isFile(), name + ' 应为普通文件')
    const content = outputs.get(name)
    if ((stat ? read(name) : undefined) !== content) changes.push({name, exists:!!stat, content})
  }
  if (changes.length) {
    const drift = changes.map(c => c.name).join(', ')
    requireThat(!args.length, '生成物漂移 ' + drift)
    requireThat(docs.length, '目录为空，保留已有生成物 ' + drift)
    publish(changes)
  }
  console.log('领域数 ' + docs.length + '，更新文件数 ' + changes.length)
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
