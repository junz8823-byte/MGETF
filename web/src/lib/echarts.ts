/**
 * Strictly tree-shaken ECharts core registration.
 * Keeps bundle lean by importing only required charts (including TreemapChart for 120-ETF heatmap),
 * components, features, and Canvas renderer.
 */
import * as echarts from 'echarts/core';
import { LineChart, BarChart, ScatterChart, TreemapChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  MarkAreaComponent,
  LegendComponent,
  VisualMapComponent,
} from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  LineChart,
  BarChart,
  ScatterChart,
  TreemapChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  MarkAreaComponent,
  LegendComponent,
  VisualMapComponent,
  LabelLayout,
  CanvasRenderer,
]);

export { echarts };
export type { EChartsCoreOption } from 'echarts/core';
