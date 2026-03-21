/** Hill γ (half-saturation on normalized scale); fixed — only λ (adstock) and α (Hill shape) are tuned in UI/optimizer. */
export const HILL_GAMMA_FIXED = 0.5

export const STEP_LABELS = ['Upload', 'Mapping', 'Transforms', 'Config', 'Comparativo', 'Elegir modelo', 'Reporte']

export const ROLE_OPTIONS = ['ignore', 'target', 'date', 'geo', 'activity', 'spend', 'control', 'competitor']

export const ROLES_WITH_CHANNEL = new Set(['activity', 'spend'])

export const ROLE_LABELS: Record<string, string> = {
  ignore: 'ignore',
  target: 'target',
  date: 'date',
  geo: 'geo',
  activity: 'activity',
  spend: 'spend',
  control: 'control',
  competitor: 'competitor',
}
