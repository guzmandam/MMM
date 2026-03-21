import { create } from 'zustand'

import type { ColumnMapping, HyperparameterConfig, Project } from '../api/mmm'

interface PipelineState {
  currentProject: Project | null
  mappings: ColumnMapping[]
  config: HyperparameterConfig | null
  report: unknown | null
  setProject: (project: Project | null) => void
  setMappings: (mappings: ColumnMapping[]) => void
  setConfig: (config: HyperparameterConfig | null) => void
  setReport: (report: unknown | null) => void
}

export const usePipelineStore = create<PipelineState>((set) => ({
  currentProject: null,
  mappings: [],
  config: null,
  report: null,
  setProject: (currentProject) => set({ currentProject }),
  setMappings: (mappings) => set({ mappings }),
  setConfig: (config) => set({ config }),
  setReport: (report) => set({ report }),
}))
