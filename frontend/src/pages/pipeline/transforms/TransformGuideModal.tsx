import { HILL_GAMMA_FIXED } from '../constants'

export function TransformGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="role-guide-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Guía de parámetros de transformación">
      <div className="role-guide-modal" onClick={(e) => e.stopPropagation()}>
        <div className="role-guide-header">
          <h3>¿Cómo elegir lambda y alpha?</h3>
          <button type="button" className="role-guide-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <p className="role-guide-intro muted">
          La saturación sigue una <strong>función de Hill</strong> (curva en S). En esta app solo ajustas dos números: λ del adstock y α de la Hill. El
          punto de media saturación γ queda fijo en {HILL_GAMMA_FIXED} (escala normalizada), alineado con el backend.
        </p>

        <div className="role-guide-tree">
          <div className="rgt-question">λ (lambda) — Adstock: ¿cuánto dura el efecto de la inversión?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              λ bajo
              <span className="rgt-note">Poco arrastre: casi todo el efecto ocurre en el mismo periodo.</span>
            </div>
            <div className="rgt-answer rgt-yes">
              λ alto
              <span className="rgt-note">Mucho arrastre: el impacto se reparte durante varios periodos.</span>
            </div>
            <div className="rgt-answer rgt-no">
              Punto de partida
              <span className="rgt-note">Social 0.30-0.45, Display 0.45-0.60, Video 0.60-0.80, TV 0.80-0.90.</span>
            </div>
          </div>

          <div className="rgt-question">α (alpha) — Hill: ¿qué tan rápido se aplana la curva de respuesta?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              α bajo
              <span className="rgt-note">La respuesta es más suave y el canal tarda más en saturarse.</span>
            </div>
            <div className="rgt-answer rgt-yes">
              α alto
              <span className="rgt-note">La curva se vuelve más agresiva y el canal llega antes al techo.</span>
            </div>
            <div className="rgt-answer rgt-no">
              Punto de partida
              <span className="rgt-note">Usa 0.5-3.0 como rango típico y ajusta mirando la forma de la señal transformada.</span>
            </div>
          </div>

          <div className="rgt-question">γ (gamma) fijo: ¿qué significa?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-no">
              Media saturación en escala normalizada
              <span className="rgt-note">
                Con stock normalizado igual a {HILL_GAMMA_FIXED}, la respuesta Hill vale 0.5. No lo mueves aquí: reduce complejidad y coincide con la
                optimización en servidor.
              </span>
            </div>
          </div>

          <div className="rgt-question">¿Cómo escoger una combinación razonable?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              1. Empieza con rangos típicos
              <span className="rgt-note">Usa el tipo de canal como referencia inicial, no como regla fija.</span>
            </div>
            <div className="rgt-answer rgt-yes">
              2. Mira la forma de la serie
              <span className="rgt-note">Busca que la línea transformada tenga sentido de negocio antes de optimizar nada.</span>
            </div>
            <div className="rgt-answer rgt-yes">
              3. Usa Optuna sim como guía
              <span className="rgt-note">La mejor combinación encontrada es un buen punto de partida, no una verdad definitiva.</span>
            </div>
            <div className="rgt-answer rgt-yes">
              4. Confirma por canal
              <span className="rgt-note">Quédate con parámetros que tengan sentido y además mejoren la correlación con ventas.</span>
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
