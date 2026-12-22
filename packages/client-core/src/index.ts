/**
 * @globetrot/client-core: view logic with no framework and no DOM, used by the web app and the phone apps.
 */
export { arcBetween, toMercator } from './arc';
export { directionsUrl } from './directions';
export {
  ATLAS_FILLS,
  MAP_STYLES,
  PALETTES,
  PIN,
  restyleSpec,
  SWATCHES,
  type MapStyleName,
} from './map-style';
export { chartBars, livePlan, parseAmount, type ChartBar } from './budget-plan';
export {
  categoryRows,
  mondayOfIsoWeek,
  moneyFigures,
  niceCeil,
  savingsSeries,
  STATUS_ORDER,
  statusRows,
  type Amount,
  type BudgetMoney,
  type SavingsHistory,
  type SavingsPoint,
} from './money-series';
export {
  buildBoard,
  dropTarget,
  FULL_HOURS,
  LIGHT_HOURS,
  LOAD_SCALE_HOURS,
  type BoardDay,
  type BoardPlace,
  type BoardStop,
} from './day-board';
