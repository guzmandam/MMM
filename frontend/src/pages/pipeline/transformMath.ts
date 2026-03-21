import { HILL_GAMMA_FIXED } from './constants'

export function applyAdstock(values: number[], lambda: number): number[] {
  return values.reduce<number[]>((acc, v, i) => {
    acc.push(v + lambda * (acc[i - 1] ?? 0))
    return acc
  }, [])
}

export function applyHillSaturation(values: number[], alpha: number, gamma: number): number[] {
  return values.map((v) => {
    const va = Math.pow(Math.max(v, 0), alpha)
    const ga = Math.pow(Math.max(gamma, 1e-6), alpha)
    return va === 0 && ga === 0 ? 0 : va / (va + ga)
  })
}

/** Hill saturation with project-fixed γ (same as backend `HILL_GAMMA_FIXED`). */
export function applyHillSaturationWithFixedGamma(values: number[], alpha: number): number[] {
  return applyHillSaturation(values, alpha, HILL_GAMMA_FIXED)
}

export { HILL_GAMMA_FIXED }

export function pearsonCorr(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length)
  if (n < 2) return 0
  const mx = x.slice(0, n).reduce((a, b) => a + b, 0) / n
  const my = y.slice(0, n).reduce((a, b) => a + b, 0) / n
  let num = 0
  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx
    const dy = y[i] - my
    num += dx * dy
    sx += dx * dx
    sy += dy * dy
  }
  const denom = Math.sqrt(sx * sy)
  return denom === 0 ? 0 : num / denom
}

export function minMaxNorm(values: number[]): number[] {
  const min = Math.min(...values)
  const max = Math.max(...values)
  if (max === min) return values.map(() => 0)
  return values.map((v) => (v - min) / (max - min))
}

export interface OptunaTrialResult {
  trial: number
  lambda: number
  alpha: number
  corr: number
}

export function runOptunaSimulation(
  rawValues: number[],
  targetValues: number[],
  lambdaRange: [number, number],
  alphaRange: [number, number],
  nTrials: number,
): OptunaTrialResult[] {
  const normTarget = minMaxNorm(targetValues)
  const results: OptunaTrialResult[] = []
  for (let i = 0; i < nTrials; i++) {
    const lambda = lambdaRange[0] + Math.random() * (lambdaRange[1] - lambdaRange[0])
    const alpha = alphaRange[0] + Math.random() * (alphaRange[1] - alphaRange[0])
    const adstocked = applyAdstock(rawValues, lambda)
    const saturated = applyHillSaturationWithFixedGamma(adstocked, alpha)
    const normSat = minMaxNorm(saturated)
    const corr = Math.abs(pearsonCorr(normSat, normTarget))
    results.push({ trial: i + 1, lambda, alpha, corr })
  }
  return results
}

export interface TransformParams {
  lambda: number
  alpha: number
}
