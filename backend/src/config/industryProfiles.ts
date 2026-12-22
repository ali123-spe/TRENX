export interface IndustryProfile {
  id: string;
  tenantId?: string;
  name: string;
  description: string;
  focusAreas: string[];
  targetAudience: string;
  prioritizeB2BIntent: boolean;
  excludedThemes: string[];
}

export const DEFAULT_INDUSTRY_PROFILES: IndustryProfile[] = [
  {
    id: 'ingsol-industrial',
    tenantId: 'ingsol',
    name: 'INGSOL — Industrial & Manufacturing',
    description:
      'B2B industrial technology, factory automation, packaging, energy, and smart manufacturing.',
    focusAreas: [
      'Industrial Automation',
      'Flexible Packaging Manufacturing',
      'SCADA and MES',
      'Industrial IoT',
      'Digital Transformation',
      'Industrial AI',
      'Predictive Maintenance',
      'Industrial Solar',
    ],
    targetAudience:
      'Plant managers, manufacturing engineers, OT/IT directors, procurement & operations leaders',
    prioritizeB2BIntent: true,
    excludedThemes: [
      'consumer electronics',
      'gaming',
      'home DIY',
      'personal entertainment',
      'B2C retail',
    ],
  },
  {
    id: 'b2b-saas',
    name: 'B2B SaaS & Enterprise Software',
    description: 'Cloud platforms, enterprise software, DevOps, and B2B workflow automation.',
    focusAreas: ['Enterprise SaaS', 'Cloud Infrastructure', 'API Integration', 'B2B Analytics'],
    targetAudience: 'CTOs, product leaders, enterprise IT buyers',
    prioritizeB2BIntent: true,
    excludedThemes: ['consumer apps', 'gaming'],
  },
  {
    id: 'custom',
    name: 'Custom Industry',
    description: 'Specify a custom industry or vertical manually.',
    focusAreas: [],
    targetAudience: 'Target buyers and decision makers in the specified industry',
    prioritizeB2BIntent: false,
    excludedThemes: [],
  },
];

export function resolveIndustryProfile(
  profileId?: string,
  customIndustry?: string,
  selectedFocusAreas?: string[]
): IndustryProfile {
  const base =
    DEFAULT_INDUSTRY_PROFILES.find((p) => p.id === profileId) ?? DEFAULT_INDUSTRY_PROFILES[0];

  if (base.id === 'custom') {
    const name = customIndustry?.trim() || 'General Industry';
    return {
      ...base,
      name,
      focusAreas: selectedFocusAreas?.length ? selectedFocusAreas : [name],
    };
  }

  return {
    ...base,
    focusAreas: selectedFocusAreas?.length ? selectedFocusAreas : base.focusAreas,
  };
}
