import type React from 'react';
import type { DashboardPanelId } from '../../lib/panels';
import AuditScreen from './AuditScreen';
import BillingScreen from './BillingScreen';
import ConsensusScreen from './ConsensusScreen';
import DataScreen from './DataScreen';
import GovernanceScreen from './GovernanceScreen';
import InterfacesScreen from './InterfacesScreen';
import KeysScreen from './KeysScreen';
import NetworksScreen from './NetworksScreen';
import NodesScreen from './NodesScreen';
import OverviewScreen from './OverviewScreen';
import SecurityScreen from './SecurityScreen';
import SupportScreen from './SupportScreen';
import type { DashboardScreenProps } from './types';
import ValidatorsScreen from './ValidatorsScreen';
import VersionsScreen from './VersionsScreen';
import WorkflowsScreen from './WorkflowsScreen';

export const PANEL_SCREEN_COMPONENTS: Record<DashboardPanelId, React.ComponentType<DashboardScreenProps>> = {
  overview: OverviewScreen,
  networks: NetworksScreen,
  nodes: NodesScreen,
  validators: ValidatorsScreen,
  consensus: ConsensusScreen,
  data: DataScreen,
  workflows: WorkflowsScreen,
  governance: GovernanceScreen,
  interfaces: InterfacesScreen,
  keys: KeysScreen,
  audit: AuditScreen,
  security: SecurityScreen,
  versions: VersionsScreen,
  billing: BillingScreen,
  support: SupportScreen,
};
