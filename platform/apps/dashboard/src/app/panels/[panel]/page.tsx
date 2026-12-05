import { DASHBOARD_PANELS } from '../../../lib/panels';
import PanelClient from '../../../components/PanelClient';

export const dynamic = 'force-dynamic';

export default async function PanelPage({ params }: { params: Promise<{ panel: string }> }) {
  const { panel: panelId } = await params;
  const panel = DASHBOARD_PANELS.find((p) => p.id === panelId) ?? DASHBOARD_PANELS[0];

  return <PanelClient panel={panel} />;
}
