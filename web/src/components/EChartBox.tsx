import { useEffect, useRef } from 'react';
import { echarts, type EChartsCoreOption } from '../lib/echarts';

export interface EChartEventParams {
  seriesName?: string;
  name?: string;
  data?: unknown;
  dataIndex?: number;
  componentType?: string;
}

interface EChartBoxProps {
  option: EChartsCoreOption;
  className?: string;
  style?: React.CSSProperties;
  onClick?: (params: EChartEventParams) => void;
  onMouseOver?: (params: EChartEventParams) => void;
  onMouseOut?: (params: EChartEventParams) => void;
  onGlobalOut?: () => void;
}

export function EChartBox({
  option,
  className,
  style,
  onClick,
  onMouseOver,
  onMouseOut,
  onGlobalOut,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ReturnType<typeof echarts.init> | null>(null);

  const handlersRef = useRef({ onClick, onMouseOver, onMouseOut, onGlobalOut });
  handlersRef.current = { onClick, onMouseOver, onMouseOut, onGlobalOut };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;

    const handleClick = (params: unknown) => {
      handlersRef.current.onClick?.(params as EChartEventParams);
    };
    const handleOver = (params: unknown) => {
      handlersRef.current.onMouseOver?.(params as EChartEventParams);
    };
    const handleOut = (params: unknown) => {
      handlersRef.current.onMouseOut?.(params as EChartEventParams);
    };
    const handleGlobalOut = () => {
      handlersRef.current.onGlobalOut?.();
    };

    chart.on('click', handleClick);
    chart.on('mouseover', handleOver);
    chart.on('mouseout', handleOut);
    chart.on('globalout', handleGlobalOut);

    let rafId: number | null = null;
    const ro = new ResizeObserver(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (chartRef.current && !chartRef.current.isDisposed()) {
          chartRef.current.resize();
        }
      });
    });
    ro.observe(el);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
      chart.off('click', handleClick);
      chart.off('mouseover', handleOver);
      chart.off('mouseout', handleOut);
      chart.off('globalout', handleGlobalOut);
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || chart.isDisposed()) return;
    chart.setOption(option, { notMerge: true, lazyUpdate: false });
  }, [option]);

  return <div ref={containerRef} className={className} style={style} />;
}
