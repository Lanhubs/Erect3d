import type { Estimate } from '../../buildGuide/types'

/** The model-specific tables a site actually works from. */
export function BuildGuideSchedules({ estimate }: { estimate: Estimate }) {
  return (
    <div>
      {estimate.schedules.map((table) => (
        <section key={table.id} className="build-guide-phase">
          <h3>{table.label}</h3>
          <table className="build-guide-table">
            <thead>
              <tr>
                {table.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{String(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {table.note && <p className="build-guide-warning">{table.note}</p>}
        </section>
      ))}
    </div>
  )
}
