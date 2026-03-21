export function RoiGlossaryModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="role-guide-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="roi-glossary-title">
      <div className="role-guide-modal report-roi-glossary-modal" onClick={(e) => e.stopPropagation()}>
        <div className="role-guide-header">
          <h3 id="roi-glossary-title">Glosario: tabla ROI</h3>
          <button type="button" className="role-guide-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <p className="role-guide-intro muted">
          Definiciones alineadas con el cálculo del backend (curva Hill + coeficientes del modelo). Las unidades del ROI siguen las de tu
          target (ventas, conversiones, etc.) frente al gasto monetario.
        </p>
        <div className="role-guide-tree report-glossary-body">
          <section className="report-glossary-block">
            <h4 className="report-glossary-term">ROI medio</h4>
            <p>
              Retorno <strong>histórico</strong> del canal: suma de la <strong>contribución</strong> atribuida por el modelo a ese canal,
              dividida entre la suma del <strong>gasto</strong> (columna de spend asociada al canal en los datos).
            </p>
            <p className="report-glossary-formula">ROI medio = Σ contribución ÷ Σ gasto</p>
            <p className="muted report-glossary-note">Si el gasto total es 0, se muestra 0.</p>
          </section>

          <section className="report-glossary-block">
            <h4 className="report-glossary-term">ROI marginal</h4>
            <p>
              Retorno <strong>incremental</strong>: qué retorno adicional se espera al subir un poco el gasto en el nivel actual, no el
              promedio de todo el historial.
            </p>
            <ol className="report-glossary-steps">
              <li>
                Se normaliza el gasto de cada periodo dividiendo por el <strong>máximo gasto</strong> del canal (valores entre 0 y 1).
              </li>
              <li>
                El punto actual <code>c</code> es la <strong>media</strong> de esos gastos normalizados.
              </li>
              <li>
                Se calcula la pendiente de la curva de saturación tipo <strong>Hill</strong>, con diferencias finitas:{' '}
                <code>(H(c + δ) − H(c)) / δ</code>, con <code>δ = max(c · 0.01, 0.01)</code> y{' '}
                <code>
                  H(x) = x<sup>α</sup> / (x<sup>α</sup> + γ<sup>α</sup>)
                </code>{' '}
                usando los <code>α</code> y <code>γ</code> del canal.
              </li>
              <li>
                Esa pendiente se multiplica por el <strong>β</strong> (coeficiente) del canal del modelo estimado.
              </li>
            </ol>
            <p className="muted report-glossary-note">
              Interpretación: unidades de target adicionales esperadas por unidad monetaria de gasto <em>en el margen</em>.
            </p>
          </section>

          <section className="report-glossary-block">
            <h4 className="report-glossary-term">Eficiencia</h4>
            <p>
              Cociente <strong>ROI marginal ÷ ROI medio</strong>. Compara el retorno incremental con el retorno medio histórico del mismo
              canal.
            </p>
            <ul className="report-glossary-bullets">
              <li>
                <strong>Cerca de 1</strong>: invertir un poco más rinde parecido al promedio del pasado.
              </li>
              <li>
                <strong>Claramente por debajo de 1</strong>: cada unidad de gasto adicional rinde menos que el promedio (típico al acercarse
                a saturación).
              </li>
            </ul>
          </section>

          <section className="report-glossary-block">
            <h4 className="report-glossary-term">Estado y recomendación</h4>
            <p>
              El <strong>estado</strong> (color) se deriva de la eficiencia: verde si eficiencia ≥ 0.7, amarillo si ≥ 0.5, rojo si es menor.
              El texto de <strong>recomendación</strong> lo genera el mismo criterio en el motor de ROI.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
