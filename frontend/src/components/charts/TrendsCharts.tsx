import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import type { RegionInterestPoint, TrendTimePoint } from '../../types';

const SERIES_COLORS = ['#6366F1', '#22D3EE', '#10B981', '#F59E0B', '#EC4899'];

interface InterestOverTimeChartProps {
  points: TrendTimePoint[];
  keywords: string[];
  height?: number;
}

export const InterestOverTimeChart: React.FC<InterestOverTimeChartProps> = ({
  points,
  keywords,
  height = 300,
}) => {
  const chartData = points.map((pt) => ({
    date: pt.date.slice(0, 10),
    ...pt.values,
  }));

  if (keywords.length === 1) {
    const kw = keywords[0];
    return (
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer>
          <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="trenxArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#6366F1" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#6366F1" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#1F2430" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="date"
              stroke="#6B7280"
              fontSize={11}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              domain={[0, 100]}
              stroke="#6B7280"
              fontSize={11}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#101218',
                borderColor: '#2A303E',
                borderRadius: '8px',
                fontSize: '12px',
                color: '#F3F4F6',
              }}
            />
            <Area
              type="monotone"
              dataKey={kw}
              stroke="#6366F1"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#trenxArea)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <LineChart data={chartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="#1F2430" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            stroke="#6B7280"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            domain={[0, 100]}
            stroke="#6B7280"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#101218',
              borderColor: '#2A303E',
              borderRadius: '8px',
              fontSize: '12px',
              color: '#F3F4F6',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          {keywords.map((kw, idx) => (
            <Line
              key={kw}
              type="monotone"
              dataKey={kw}
              stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

interface RegionInterestChartProps {
  regions: RegionInterestPoint[];
  keywords: string[];
  height?: number;
}

export const RegionInterestChart: React.FC<RegionInterestChartProps> = ({
  regions,
  keywords,
  height = 280,
}) => {
  const topRegions = regions.slice(0, 10).map((r) => ({
    region: r.region,
    ...r.values,
  }));

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart
          data={topRegions}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 24, bottom: 4 }}
        >
          <CartesianGrid stroke="#1F2430" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            domain={[0, 100]}
            stroke="#6B7280"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            type="category"
            dataKey="region"
            width={110}
            stroke="#9CA3AF"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#101218',
              borderColor: '#2A303E',
              borderRadius: '8px',
              fontSize: '12px',
              color: '#F3F4F6',
            }}
          />
          {keywords.map((kw, idx) => (
            <Bar
              key={kw}
              dataKey={kw}
              fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
              radius={[0, 4, 4, 0]}
              barSize={keywords.length > 1 ? 8 : 14}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
