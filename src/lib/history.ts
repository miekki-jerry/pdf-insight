import { analysis, type Analysis } from './schema'
const key = 'pdf-insight:history:v1'
export function readHistory(): Analysis[] {
  try {
    return analysis
      .array()
      .max(5)
      .parse(JSON.parse(localStorage.getItem(key) ?? '[]'))
  } catch {
    return []
  }
}
export function saveHistory(items: Analysis[]) {
  try {
    if (items.length) localStorage.setItem(key, JSON.stringify(items))
    else localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
