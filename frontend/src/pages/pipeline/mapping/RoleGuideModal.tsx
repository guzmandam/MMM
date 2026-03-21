export function RoleGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="role-guide-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Guía de roles">
      <div className="role-guide-modal" onClick={(e) => e.stopPropagation()}>
        <div className="role-guide-header">
          <h3>¿Qué rol asigno a cada columna?</h3>
          <button type="button" className="role-guide-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <p className="role-guide-intro muted">Sigue este árbol de decisión para cada columna de tu CSV.</p>

        <div className="role-guide-tree">
          <div className="rgt-question">¿Es la columna de fecha o período de tiempo?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="date">
                date
              </span>
              <span className="rgt-note">
                Solo puede haber <strong>una</strong> columna date.
              </span>
            </div>
          </div>

          <div className="rgt-question">¿Es la métrica de negocio que quieres explicar? (ventas, conversiones, revenue…)</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="target">
                target
              </span>
              <span className="rgt-note">
                Solo puede haber <strong>una</strong> columna target.
              </span>
            </div>
          </div>

          <div className="rgt-question">¿Es una variable de canal de marketing?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí → ¿Qué tipo?
              <div className="rgt-sub-branch">
                <div className="rgt-sub-item">
                  <span className="role-chip role-chip--active" data-role="activity">
                    activity
                  </span>
                  <span className="rgt-note">
                    Métricas de exposición: impresiones, GRPs, clics, visualizaciones. <em>No es dinero gastado.</em>
                  </span>
                </div>
                <div className="rgt-sub-item">
                  <span className="role-chip role-chip--active" data-role="spend">
                    spend
                  </span>
                  <span className="rgt-note">
                    Inversión en dinero para ese canal. Si tienes <em>ambas</em> para el mismo canal, usa{' '}
                    <strong>activity</strong> como métrica principal y <strong>spend</strong> para el ROI.
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="rgt-question">¿Es una variable externa que afecta las ventas pero no es un canal tuyo? (precio, distribución, clima, macro…)</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="control">
                control
              </span>
              <span className="rgt-note">El modelo la usará como covariable sin transformación de adstock/saturación.</span>
            </div>
          </div>

          <div className="rgt-question">¿Es publicidad de un competidor o variable de mercado competitivo?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="competitor">
                competitor
              </span>
              <span className="rgt-note">Se espera un coeficiente negativo en el modelo (su gasto reduce tus ventas).</span>
            </div>
          </div>

          <div className="rgt-question">¿La columna identifica una región, país o unidad geográfica?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="geo">
                geo
              </span>
              <span className="rgt-note">Útil cuando el dataset tiene filas por geo + período.</span>
            </div>
          </div>

          <div className="rgt-question">¿Ninguna de las anteriores? (IDs, duplicados, columnas calculadas que no aportan…)</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-no">
              →{' '}
              <span className="role-chip role-chip--active" data-role="ignore">
                ignore
              </span>
              <span className="rgt-note">La columna no entra al modelo.</span>
            </div>
          </div>
        </div>

        <div className="role-guide-footer">
          <button type="button" onClick={onClose}>
            Entendido
          </button>
        </div>
      </div>
    </div>
  )
}
