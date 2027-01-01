import { Component } from "react";
import type { ReactNode, ErrorInfo } from "react";
import { Routes, Route, Navigate} from "react-router";
import { AppLayout } from "./components/layout/AppLayout";
import { Dashboard } from "./pages/Dashboard";
import { GenerationPipeline } from "./pages/GenerationPipeline";
import ToolsPage from "./pages/ToolsPage";
import PipelineConfigPage from "./pages/PipelineConfigPage";
import { GeneratePage } from "./pages/GeneratePage";
import { ToolRunPage } from "./pages/ToolRunPage";
import { NewCampaignPage } from "./pages/NewCampaignPage";
import { CampaignDetailPage } from "./pages/CampaignDetailPage";
import { CampaignWorkspacePage } from "./pages/CampaignWorkspacePage";
import { MesaPage } from "./pages/MesaPage";
import { TableroMarcaPage } from "./pages/TableroMarcaPage";
import { ReviewPage } from "./pages/ReviewPage";
import { PortalPage } from "./pages/PortalPage";
import { BrandProvider } from "./lib/BrandContext";
import { BrandSettings } from "./pages/BrandSettings";
import { ContentPage } from "./pages/ContentPage";
import { WorkPage } from "./pages/WorkPage";
import { IntegrationsPage } from "./pages/IntegrationsPage";
import { AutomationsPage } from "./pages/AutomationsPage";
import { PautaPage } from "./pages/PautaPage";
import { PautaMarcasPage } from "./pages/PautaMarcasPage";
import { ChatPage } from "./pages/ChatPage";
// v1 (ManualLab) está desconectada del flujo pero el archivo se mantiene en disco
// como fallback. Si alguien lo necesita: importar y agregar de vuelta la ruta.
import { ManualLabV2 } from "./pages/ManualLabV2";
import { DeliveriesPage } from "./pages/DeliveriesPage";
import { PlanPage } from "./pages/PlanPage";
import { ClientLayout } from "./components/layout/ClientLayout";
import { MeProvider, TeamOnly } from "./lib/MeContext";
import { AccesosPage } from "./pages/AccesosPage";
import { SemaforoPage } from "./pages/SemaforoPage";
import { ReportePage } from "./pages/ReportePage";
import { PerfilPage } from "./pages/PerfilPage";
import { ReferenciasPage } from "./pages/ReferenciasPage";
import { TableroPage } from "./pages/TableroPage";
import { BandejaPage } from "./pages/BandejaPage";
import { InicioPage } from "./pages/InicioPage";
import { ClienteCalendarioPage } from "./pages/ClienteCalendarioPage";
import { ClienteMaterialPage } from "./pages/ClienteMaterialPage";
import { ClientePersonasPage } from "./pages/ClientePersonasPage";
import { ClienteInicioPage } from "./pages/ClienteInicioPage";
import { MarcaPage } from "./pages/MarcaPage";
import { InicioEntrada, MarcaEntrada, SoloPanel } from "./pages/marca/MarcaEntrada";
import { ContextoPage } from "./pages/marca/ContextoPage";
import { StoryboardsPage } from "./pages/StoryboardsPage";
import { FormatosPage } from "./pages/FormatosPage";
import { EstrategiaPage } from "./pages/EstrategiaPage";
import { ProduccionPage } from "./pages/ProduccionPage";
import { EditorProjectPage } from "./pages/EditorProjectPage";
import { VoiceLab } from "./pages/VoiceLab";
import { EcommerceBatch } from "./pages/EcommerceBatch";

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("ErrorBoundary caught:", error, info); }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, color: "#ff6b6b", fontFamily: "monospace", fontSize: 14 }}>
          <h2 style={{ color: "#fff", marginBottom: 12 }}>Component Error</h2>
          <pre style={{ whiteSpace: "pre-wrap", background: "#1a1a1a", padding: 16, borderRadius: 8 }}>
            {this.state.error.message}{"\n\n"}{this.state.error.stack}
          </pre>
          <button onClick={() => this.setState({ error: null })} style={{ marginTop: 12, padding: "8px 16px", background: "#333", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}>
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      {/* Public client review + portal — no BrandProvider / no app nav (token in URL) */}
      <Route path="/review/:token" element={<ReviewPage />} />
      <Route path="/portal/:token" element={<PortalPage />} />
      {/* Lo que ve el cliente (studio-v2 §11). Hoy: vista previa para el equipo con la marca activa. */}
      <Route path="/cliente" element={<MeProvider><BrandProvider><ClientLayout /></BrandProvider></MeProvider>}>
        <Route index element={<ClienteInicioPage />} />
        <Route path="entregas" element={<ErrorBoundary><DeliveriesPage mode="cliente" /></ErrorBoundary>} />
        <Route path="marca" element={<div className="h-full overflow-y-auto md:overflow-hidden"><MarcaPage readOnly /></div>} />
        <Route path="calendario" element={<ClienteCalendarioPage />} />
        <Route path="material" element={<ClienteMaterialPage />} />
        <Route path="personas" element={<ClientePersonasPage />} />
        <Route path="reporte" element={<ReportePage mode="cliente" />} />
      </Route>
      <Route
        path="/dashboard"
        element={
          <MeProvider>
            <TeamOnly>
              <BrandProvider>
                <AppLayout />
              </BrandProvider>
            </TeamOnly>
          </MeProvider>
        }
      >
        {/* studio-v2: la entrada es Marca; el "¿Qué hacemos hoy?" (DashboardHome) se reemplazó por Producción. */}
        <Route index element={<ErrorBoundary><InicioEntrada /></ErrorBoundary>} />
        <Route path="todas" element={<InicioPage />} />
        <Route path="storyboards" element={<SoloPanel><ErrorBoundary><StoryboardsPage /></ErrorBoundary></SoloPanel>} />
        <Route path="formatos" element={<SoloPanel><ErrorBoundary><FormatosPage /></ErrorBoundary></SoloPanel>} />
        <Route path="marca" element={<ErrorBoundary><MarcaEntrada /></ErrorBoundary>} />
        <Route path="marca/contexto" element={<SoloPanel><ErrorBoundary><ContextoPage /></ErrorBoundary></SoloPanel>} />
        <Route path="estrategia" element={<SoloPanel><ErrorBoundary><EstrategiaPage /></ErrorBoundary></SoloPanel>} />
        <Route path="marca/material" element={<SoloPanel><MarcaPage /></SoloPanel>} />
        <Route path="perfil" element={<SoloPanel><ErrorBoundary><PerfilPage /></ErrorBoundary></SoloPanel>} />
        <Route path="referencias" element={<SoloPanel><ErrorBoundary><ReferenciasPage /></ErrorBoundary></SoloPanel>} />
        <Route path="produccion" element={<ProduccionPage />} />
        <Route path="accesos" element={<AccesosPage />} />
        <Route path="clientes" element={<SemaforoPage />} />
        <Route path="reporte" element={<ReportePage />} />
        <Route path="semaforo" element={<Navigate to="/dashboard/clientes" replace />} />
        <Route path="tablero/:id" element={<TableroPage />} />
        <Route path="bandeja" element={<BandejaPage />} />
        <Route path="chat" element={<ChatPage />} />
        {/* Campañas: el tablero por estado. "trabajo" queda como redirect —
            era la ruta vieja y hay links guardados apuntando ahí. */}
        <Route path="campanas" element={<WorkPage />} />
        <Route path="trabajo" element={<Navigate to="/dashboard/campanas" replace />} />
        <Route path="content" element={<ContentPage />} />
        {/* Entregas a la marca: láminas, comentarios, aprobación (studio-v2 P.4) */}
        <Route path="entregas" element={<ErrorBoundary><DeliveriesPage /></ErrorBoundary>} />
        {/* El plan: tablero por fase y semana/mes según la estrategia (brand-integrations §3) */}
        <Route path="entregas/plan" element={<ErrorBoundary><PlanPage /></ErrorBoundary>} />
        <Route path="brand" element={<BrandSettings />} />
        <Route path="integrations" element={<IntegrationsPage />} />
        <Route path="automations" element={<AutomationsPage />} />
        <Route path="pauta" element={<ErrorBoundary><PautaPage /></ErrorBoundary>} />
        <Route path="pauta/marcas" element={<ErrorBoundary><PautaMarcasPage /></ErrorBoundary>} />
        <Route path="performance/organic" element={<Navigate to="/dashboard/reporte" replace />} />
        <Route path="performance/ads" element={<Navigate to="/dashboard/pauta" replace />} />
        <Route path="brands" element={<Dashboard />} />
        <Route path="brands/:brandId" element={<BrandSettings />} />
        <Route path="brands/:brandId/generate" element={<GenerationPipeline />} />
        <Route path="campaigns" element={<Navigate to="/dashboard/campanas" replace />} />
        <Route path="campaigns/new" element={<NewCampaignPage />} />
        <Route path="campaigns/:campaignId" element={<CampaignDetailPage />} />
        <Route path="campaigns/:campaignId/mesas" element={<ErrorBoundary><CampaignWorkspacePage /></ErrorBoundary>} />
        <Route path="mesas/:mesaId" element={<ErrorBoundary><MesaPage /></ErrorBoundary>} />
        <Route path="tableros/:tableroId" element={<ErrorBoundary><TableroMarcaPage /></ErrorBoundary>} />
        <Route path="generate" element={<GeneratePage />} />
        <Route path="generate/:toolId" element={<ErrorBoundary><ToolRunPage /></ErrorBoundary>} />
        {/* /dashboard/lab ahora es v2 (el "Manual Lab" único). /dashboard/lab-v2 queda
            como alias por compat con cualquier link viejo apuntando a la beta. */}
        <Route path="lab" element={<ErrorBoundary><ManualLabV2 /></ErrorBoundary>} />
        <Route path="lab-v2" element={<ErrorBoundary><ManualLabV2 /></ErrorBoundary>} />
        {/* Editor de proyectos timeline.json (Claude + UI editan el mismo archivo) */}
        <Route path="editor" element={<ErrorBoundary><EditorProjectPage /></ErrorBoundary>} />
        <Route path="voice-lab" element={<ErrorBoundary><VoiceLab /></ErrorBoundary>} />
        <Route path="ecommerce-batch" element={<ErrorBoundary><EcommerceBatch /></ErrorBoundary>} />
        <Route path="tools/images" element={<ToolsPage />} />
        <Route path="tools/video" element={<ToolsPage />} />
        <Route path="pipeline" element={<PipelineConfigPage />} />
      </Route>
    </Routes>
  );
}

export default App;
