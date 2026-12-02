let optimizeDone = false
const listeners = new Set()

export function getOptimizeDone() {
  return optimizeDone
}

export function setOptimizeDone(next) {
  if (optimizeDone === next) return
  optimizeDone = next
  listeners.forEach((listener) => listener(optimizeDone))
}

export function subscribeOptimizeDone(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
