# Aging regimes lab

[**Open the lab**](https://inquilinekea.github.io/fedichev-aging-3d/)

Interactive 3D simulation of the minimal aging model of Fedichev & Gruber,
"A Minimal Model Explains Aging Regimes and Guides Intervention Strategies"
(bioRxiv 10.1101/2025.08.25.671954), built to test which of its conclusions survive
changes of representation, ruleset and environment. A second tab applies the same
one-rule-at-a-time approach to Sugarscape, the agent model that opens Beinhocker's
*The Origin of Wealth*.

    npm install
    npm run dev          # http://127.0.0.1:5173
    npm run robustness   # recompute public/robustness.json headlessly (copy from results/)

## The paper model (Eq. 1)

    dz0/dt = -eps(Z) z0 + g z0^2 + lam Z + J0 + f0(t),   <f0 f0> = 2 D0 delta(t)
    dZ/dt  = theta,    eps(Z) = eps0 - lamP Z

`z0` is the resilience/stress mode, `Z` the accumulated irreversible damage, `D0` the noise.
Death is escape of `z0` over the barrier. `eps0 > 0` is the stable (human-like) regime,
`eps0 < 0` the unstable (fly/worm-like) regime. Interventions: Level 1 shifts `J0`
for a while, Level 2 lowers `D0`, Level 3 lowers `theta`.

## What is in the app

- **One human**: an animated person next to a ball in a valley. The ball is the person's
  blood-test frailty score (DOSI, Pyrkov et al. 2021; the model's `z0`); the valley is `U(z0)`,
  and rows further back are the same valley in later years. A fall plays as a fall and kicks
  the ball; injury or illness puts the person in bed and tilts the valley for some weeks.
  Uses the `human` preset, tuned to the paper's human numbers (limit 120 yr, median 78,
  mortality doubling 7.7 yr; recovery time at 40 is 6.1 weeks against the paper's 4).
  Shock sizes and the steps / RDW / NLR read-outs are assumptions, see `src/person/model.js`.
  The figure is "Casual Male" from Quaternius' Ultimate Animated Character Pack (CC0).

- **Aging model**: the cohort diffuses on the landscape `U(z0)` drawn for every age. The
  green line is the well, the red line the barrier top; they merge at `tmax`. Dead
  individuals stack at the edge by age of death. Charts show survival, log mortality,
  1/variance, recovery rate and mean z0 for a 3000-individual reference run; "Pin curves"
  keeps the previous run in grey for comparison.
- **Robustness matrix**: every paper conclusion re-tested under each single modification.
- **Sugarscape**: rule toggles (goods, trade, heredity, inheritance, tax, seasons, death
  rule) and a sweep. With a Fedichev death rule each agent carries its own `z0`, `Z`;
  hunger enters as the stress force `J`.

## Modifications

| Axis | Variants |
|---|---|
| Representation | reduced Langevin (paper); micro model with 3 fast modes and discrete, saturating damage sites; saturating-removal comparator (Karin-Alon type) |
| Damage law | linear (paper); Poisson jumps; saturating; self-accelerating; stress feedback |
| Noise | white (paper); coloured; multiplicative; heavy-tailed |
| Nonlinearity | quadratic (paper); cubic two-sided; linear with fixed failure threshold |
| Environment | constant (paper); periodic stress; extrinsic mortality; individual heterogeneity; fluctuating noise level |

## Tests and thresholds (my own choices)

Stable regime, "holds" when:
- Gompertz: log-hazard vs age linear with R² > 0.95 between the 3rd and 90th percentile of deaths.
- Variance: 1/var linear in age (R² > 0.95), pole within 15% of `tmax`, exponent within 0.25 of 1.
- Slowing: recovery rate (from lag autocorrelation) linear, R² > 0.9, zero within 15% of `tmax`.
- Max lifespan: 99.9th percentile between 0.75 and 1.1 `tmax`.
- Level 2: halving `D0` raises the median by > 4% and the 99th percentile by less than half as much.
- Gap: `tmax - mean` scales as `D0^1` (within 0.25) across `D0` x0.5, x1, x2.
- Level 3: `theta` x0.7 stretches median and 99th percentile by 1/0.7 within 10%.
- Level 1: less than 15% of a temporary z0 shift is left 0.1 median-lifespans after it stops.

Unstable regime: late log-mortality slope < 0.2 of the early slope; KS distance < 0.05 between
survival curves rescaled by mean lifespan; z0 correlation time longer than the median life;
halving `D0` changes the median by < 30%; > 25% of a z0 shift and a lifespan gain remain after
a short treatment. "Partly" uses looser bounds (see `src/aging/analysis.js`).

## Limitations

- Parameters are illustrative, not fitted to data. `tmax` is the saddle-node age of the
  mean damage path.
- I read the paper from its open-access Research Square posting; the supplementary
  appendices were not available, so escape-rate details follow from Eq. 1 directly.
- The unstable preset adds a reflecting floor at z0 = 0 (z0 as a non-negative load);
  without it survivors selected from the negative side never die.
- The unstable Level 1 threshold was loosened after seeing that the survivor-mean
  estimator is noisy (28% to 75% retained across near-identical variants).
- The matrix changes one ingredient at a time; interactions are not swept.
- Sugarscape reproduction is asexual budding with a wealth split, which caps individual
  wealth and lowers Gini; this is a rule choice, not a result about heredity in general.

## Paper copy

`paper/` holds the Research Square posting of the paper by P. O. Fedichev and J. Gruber,
licensed CC BY 4.0, and its extracted text.


## Start here: landscape intuition and accessible controls

The public entry now opens a lightweight analytical 2D snapshot of the identical human model (no WebGL required). At fixed age compare the unforced and force-tilted potentials, the age-40 reference, the restoring root, escape barrier, local small-disturbance recovery time and barrier height relative to noise. All are calculated from the model's existing Eq. 1 parameter values, not fitted to new data. The 3D individual, cohort, robustness matrix and Sugarscape modules retain their numerical engines and can be opened directly via `?tab=person`, `?tab=aging`, `?tab=matrix` or `?tab=wealth`. Narrow layouts stack the viewer and controls; matrix cells can be tapped or keyboard focused to read their actual diagnostics. If a 3D context fails, the guide and cached matrix still work. The older 3D vital displays and perturbation labels remain synthetic teaching assumptions, not medical assessments.
