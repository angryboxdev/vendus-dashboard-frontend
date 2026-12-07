import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { appMainClass } from "./lib/app-main";

import { CustosFixosPage } from "./pages/dre/CustosFixosPage";
import { CustosVariaveisPage } from "./pages/dre/CustosVariaveisPage";
import { DemonstrativoPage } from "./pages/dre/DemonstrativoPage";
import { DreLayout } from "./pages/dre/DreLayout";
import { FluxoCaixaPage } from "./pages/dre/FluxoCaixaPage";
import { ConferenciaVendasPage } from "./pages/dre/ConferenciaVendasPage";
import { PlataformasPage } from "./pages/dre/PlataformasPage";
import { ControleGeralPage } from "./pages/dre/ControleGeralPage";
import { ReceitaBrutaPage } from "./pages/dre/ReceitaBrutaPage";
import { MovimentacoesPage } from "./pages/stock/MovimentacoesPage";
import { FichasTecnicasPage } from "./pages/stock/FichasTecnicasPage";
import { StockLayout } from "./pages/stock/StockLayout";
import { InventoryIndexRedirect, InventoryLayout } from "./pages/stock/InventoryLayout";
import { StockMovementHistoryPage } from "./pages/stock/StockMovementHistoryPage";
import { StockPage } from "./pages/stock/StockPage";
import { Sidebar } from "./modules/sidebar/adapters/in/SidebarView.tsx";
import { SidebarProvider } from "./modules/sidebar/sidebar.module.tsx";
import { NovoRhJoinPage, NovoRhPage } from "./modules/novo-rh/novo-rh.module.tsx";
import { CashClosingPage } from "./pages/cashClosing/CashClosingPage";
import { CashClosingsProvider } from "./modules/cash-closings/cash-closings.module.tsx";
import { CashClosingsHubView } from "./modules/cash-closings/adapters/in/CashClosingsHubView.tsx";
import { TerminalPage } from "./pages/terminal/TerminalPage";
import { KdsPage } from "./pages/kds/KdsPage";
import { LoginPage } from "./pages/LoginPage";
import { AccessProvider } from "./modules/access/access.module.tsx";
import { UsersView } from "./modules/access/adapters/in/UsersView.tsx";
import { UserEditorView } from "./modules/access/adapters/in/UserEditorView.tsx";
import { ProfilesView } from "./modules/access/adapters/in/ProfilesView.tsx";
import { HomeRedirect } from "./modules/access/adapters/in/HomeRedirect.tsx";
import { PrintOrdersPage } from "./pages/orders/PrintOrdersPage";
import { FinanceV2Layout } from "./modules/finance-v2/adapters/in/FinanceV2Layout";
import { InvoicesPage as FinanceV2InvoicesPage } from "./modules/finance-v2/adapters/in/InvoicesPage";
import { ReviewPage as FinanceV2ReviewPage } from "./modules/finance-v2/adapters/in/ReviewPage";
import { SettingsInvoicesPage as FinanceV2SettingsInvoicesPage } from "./modules/finance-v2/adapters/in/SettingsInvoicesPage";
import { SettingsLayout as FinanceV2SettingsLayout } from "./modules/finance-v2/adapters/in/SettingsLayout";
import { SettingsCategoriesPage as FinanceV2SettingsCategoriesPage } from "./modules/finance-v2/adapters/in/SettingsCategoriesPage";
import { SettingsAccountingPage as FinanceV2SettingsAccountingPage } from "./modules/finance-v2/adapters/in/SettingsAccountingPage";
import { SettingsBranchPage as FinanceV2SettingsBranchPage } from "./modules/finance-v2/adapters/in/SettingsBranchPage";
import { InvoiceSheetPage as FinanceV2InvoiceSheetPage } from "./modules/finance-v2/adapters/in/InvoiceSheetPage";
import { LoansPage } from "./modules/loans/adapters/in/LoansPage";
import { LoansProvider } from "./modules/loans/loans.module";
import { PayablesPage as FinanceV2PayablesPage } from "./modules/finance-v2/adapters/in/PayablesPage";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { CrmLayout } from "./pages/crm/CrmLayout";
import { CrmDashboardPage } from "./pages/crm/CrmDashboardPage";
import { CrmCustomersPage } from "./modules/crm/adapters/in/CrmCustomersPage";
import { CrmCustomerDetailPage } from "./pages/crm/CrmCustomerDetailPage";
import { CrmParametersPage } from "./pages/crm/CrmParametersPage";
import { FinancialBaseProvider } from "./modules/financial-base/financial-base.module.tsx";
import { CostCentersView } from "./modules/financial-base/adapters/in/CostCentersView.tsx";
import { SuppliersView } from "./modules/financial-base/adapters/in/SuppliersView.tsx";
import { SupplierDetailView } from "./modules/financial-base/adapters/in/SupplierDetailView.tsx";
import { InvoicesProvider } from "./modules/invoices/invoices.module.tsx";
import { InvoicesView } from "./modules/invoices/adapters/in/InvoicesView.tsx";
import { InvoicesScreenGate, NewScreenOr, RecurrencesScreenGate } from "./modules/finance-v2/adapters/in/LiveInvoicesScreen.tsx";
import { BanksPage } from "./modules/bank-statements/adapters/in/v2/BanksPage.tsx";
import { AccountPage } from "./modules/bank-statements/adapters/in/v2/AccountPage.tsx";
import { MonthPage } from "./modules/bank-statements/adapters/in/v2/MonthPage.tsx";
import { EmailIntakeSettingsView } from "./modules/invoices/adapters/in/EmailIntakeSettingsView.tsx";
import { IntegrationsPage } from "./pages/settings/IntegrationsPage.tsx";
import { AccountingProvider } from "./modules/accounting/accounting.module.tsx";
import { AccountingView } from "./modules/accounting/adapters/in/AccountingView.tsx";
import { PayableEntriesProvider } from "./modules/payable-entries/payable-entries.module.tsx";
import { PayableEntriesView } from "./modules/payable-entries/adapters/in/PayableEntriesView.tsx";
import { BankStatementsProvider } from "./modules/bank-statements/bank-statements.module.tsx";
import { BankAccountCalendarView } from "./modules/bank-statements/adapters/in/BankAccountCalendarView.tsx";
import { MonthDetailView } from "./modules/bank-statements/adapters/in/MonthDetailView.tsx";
import { RecurringMovementsView } from "./modules/bank-statements/adapters/in/RecurringMovementsView.tsx";
import { BankAccountsProvider } from "./modules/bank-accounts/bank-accounts.module.tsx";
import { BanksView } from "./modules/bank-accounts/adapters/in/BanksView.tsx";
import { BankAccountsView } from "./modules/bank-accounts/adapters/in/BankAccountsView.tsx";
import { PayableRecurrencesProvider } from "./modules/payable-recurrences/payable-recurrences.module.tsx";
import { RecurrenceDetailView } from "./modules/payable-recurrences/adapters/in/RecurrenceDetailView.tsx";
import { RecurrencesView } from "./modules/payable-recurrences/adapters/in/RecurrencesView.tsx";
import { RecurrencesMonthlyView } from "./modules/payable-recurrences/adapters/in/RecurrencesMonthlyView.tsx";
import { AirMenuProvider } from "./modules/air-menu/air-menu.module.tsx";
import { AirMenuView } from "./modules/air-menu/adapters/in/AirMenuView.tsx";
import { VendusProvider } from "./modules/vendus/vendus.module.tsx";
import { VendusView } from "./modules/vendus/adapters/in/VendusView.tsx";
import { SalesAnalysisProvider } from "./modules/sales-analysis/sales-analysis.module.tsx";
import { SalesAnalysisView } from "./modules/sales-analysis/adapters/in/SalesAnalysisView.tsx";
import { DevicePairingGate } from "./modules/location-credentials/adapters/in/DevicePairingGate.tsx";
import { OrganizationProvider } from "./modules/organization/organization.module.tsx";
import { OrganizationProfileView } from "./modules/organization/adapters/in/OrganizationProfileView.tsx";
import { CompanyStructureLayout } from "./modules/organization/adapters/in/CompanyStructureLayout.tsx";
import { LocationsAdminView } from "./modules/locations/adapters/in/LocationsAdminView.tsx";
import { DocumentsProvider } from "./modules/documents/documents.module.tsx";
import { CalendarProvider } from "./modules/calendar/calendar.module.tsx";
import { CalendarView } from "./modules/calendar/adapters/in/CalendarView.tsx";
import { CompanyDocumentsView } from "./modules/documents/adapters/in/CompanyDocumentsView.tsx";
import { SalesDeclarationProvider } from "./modules/sales-declaration/sales-declaration.module.tsx";
import { SalesDeclarationView } from "./modules/sales-declaration/adapters/in/SalesDeclarationView.tsx";
import { InvoicingProvider } from "./modules/invoicing/invoicing.module.tsx";
import { InvoicingLayout } from "./modules/invoicing/adapters/in/InvoicingLayout.tsx";
import { PosProvider } from "./modules/pos/pos.module.tsx";
import { PosScreen } from "./modules/pos/adapters/in/PosScreen.tsx";
import { PosProductsView } from "./modules/pos/adapters/in/PosProductsView.tsx";
import { PosSettingsView } from "./modules/pos/adapters/in/PosSettingsView.tsx";
import { IssueDocumentView } from "./modules/invoicing/adapters/in/IssueDocumentView.tsx";
import { DocumentsView as InvoicingDocumentsView } from "./modules/invoicing/adapters/in/DocumentsView.tsx";
import { SaftExportView } from "./modules/invoicing/adapters/in/SaftExportView.tsx";
import { AtCommunicationView } from "./modules/invoicing/adapters/in/AtCommunicationView.tsx";
import { AT_WEBSERVICE_ENABLED } from "./modules/invoicing/domain/entities/invoicing.ts";
import { SeriesView as InvoicingSeriesView } from "./modules/invoicing/adapters/in/SeriesView.tsx";
import { LocationCredentialsAdminView } from "./modules/location-credentials/adapters/in/LocationCredentialsAdminView.tsx";
import { StockPurchaseReviewProvider } from "./modules/stock-purchase-review/stock-purchase-review.module.tsx";
import { StockPurchaseReviewsListView } from "./modules/stock-purchase-review/adapters/in/StockPurchaseReviewsListView.tsx";
import { StockPurchaseReviewDetailView } from "./modules/stock-purchase-review/adapters/in/StockPurchaseReviewDetailView.tsx";
import { StockCountProvider } from "./modules/stock-count/stock-count.module.tsx";
import { StockCountSessionsListView } from "./modules/stock-count/adapters/in/StockCountSessionsListView.tsx";
import { StockCountSessionDetailView } from "./modules/stock-count/adapters/in/StockCountSessionDetailView.tsx";
import { StockPlanningProvider } from "./modules/stock-planning/stock-planning.module.tsx";
import { PlanningMainView } from "./modules/stock-planning/adapters/in/PlanningMainView.tsx";
import { PlanningAlertsView } from "./modules/stock-planning/adapters/in/PlanningAlertsView.tsx";
import { SuggestedPurchaseListView } from "./modules/stock-planning/adapters/in/SuggestedPurchaseListView.tsx";
import { ForecastHistoryView } from "./modules/stock-planning/adapters/in/ForecastHistoryView.tsx";
import { EmployeePortalProvider } from "./modules/employee-portal/employee-portal.module.tsx";
import { PortalLayout } from "./modules/employee-portal/adapters/in/PortalLayout.tsx";
import { PortalScheduleView } from "./modules/employee-portal/adapters/in/PortalScheduleView.tsx";
import { PortalDocumentsView } from "./modules/employee-portal/adapters/in/PortalDocumentsView.tsx";
import { PortalLeaveView } from "./modules/employee-portal/adapters/in/PortalLeaveView.tsx";
import { PortalHomeView } from "./modules/employee-portal/adapters/in/PortalHomeView.tsx";
import { PortalProfileView } from "./modules/employee-portal/adapters/in/PortalProfileView.tsx";
import { PortalMoreView } from "./modules/employee-portal/adapters/in/PortalMoreView.tsx";
import { PortalNewsView } from "./modules/employee-portal/adapters/in/PortalNewsView.tsx";
import { PortalCustomRequestsView, PortalTasksView, PortalTeamView } from "./modules/employee-portal/adapters/in/PortalWorkViews.tsx";

/** Área principal ao lado da sidebar (ver `appMainClass`). */
function AppMain({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <main className={appMainClass(pathname)}>{children}</main>;
}

export default function App() {
  return (
    <Routes>
      {/* Página de login (pública) */}
      <Route path="/login" element={<LoginPage />} />
      {/* Pedido de adesão por convite (FE-054) — público, sem sessão */}
      <Route path="/aderir/:code" element={<NovoRhJoinPage />} />

      {/* O quiosque do RH antigo saiu (ADR-0040, fase 5): pica-se no Portal. */}
      <Route path="/kiosk/*" element={<Navigate to="/portal" replace />} />

      {/* Impressão de pedidos — standalone sem auth (uso interno cozinha) */}
      <Route path="/print-orders" element={<PrintOrdersPage />} />

      {/* Terminal — launcher standalone para funcionários */}
      <Route path="/terminal" element={<TerminalPage />} />

      {/* Fecho de caixa — standalone sem auth */}
      <Route
        path="/fecho"
        element={
          <DevicePairingGate>
            <CashClosingPage />
          </DevicePairingGate>
        }
      />

      {/* KDS — ecrã de cozinha standalone sem auth */}
      <Route
        path="/kds"
        element={
          <DevicePairingGate>
            <KdsPage />
          </DevicePairingGate>
        }
      />

      {/* POS do Mezza — ecrã inteiro, sem a barra lateral; sai-se só com PIN de gestor. Documentos de formação. */}
      <Route
        path="/pos"
        element={
          <ProtectedRoute>
            <PosProvider>
              <PosScreen />
            </PosProvider>
          </ProtectedRoute>
        }
      />

      {/* Portal do Colaborador — mobile, sem a barra lateral de gestão */}
      <Route
        path="/portal"
        element={
          <ProtectedRoute allowEmployee>
            <EmployeePortalProvider>
              <PortalLayout />
            </EmployeePortalProvider>
          </ProtectedRoute>
        }
      >
        <Route index element={<PortalHomeView />} />
        <Route path="escala" element={<PortalScheduleView />} />
        <Route path="documentos" element={<PortalDocumentsView />} />
        <Route path="ausencias" element={<PortalLeaveView />} />
        <Route path="perfil" element={<PortalProfileView />} />
        <Route path="mais" element={<PortalMoreView />} />
        <Route path="comunicados" element={<PortalNewsView />} />
        <Route path="tarefas" element={<PortalTasksView />} />
        <Route path="solicitacoes" element={<PortalCustomRequestsView />} />
        <Route path="equipa" element={<PortalTeamView />} />
        <Route path="*" element={<Navigate to="/portal" replace />} />
      </Route>

      {/* Layout principal com sidebar */}
      <Route
        path="*"
        element={
          <ProtectedRoute>
            <SidebarProvider>
            <div className="flex min-h-screen bg-[#FAF6F3]">
              {/* A barra lateral fica como estava (fonte e aspeto anteriores ao Design System). */}
              <div className="contents font-legacy">
                <Sidebar />
              </div>
              <AppMain>
                <Routes>
                <Route path="/" element={<HomeRedirect />} />
                <Route
                  path="/dre"
                  element={<Navigate to="/dre/demonstrativo" replace />}
                />
                <Route element={<DreLayout />}>
                  <Route path="/dre/demonstrativo" element={<DemonstrativoPage />} />
                  <Route path="/dre/fluxo-caixa" element={<FluxoCaixaPage />} />
                  <Route path="/dre/conferencia-vendas" element={<ConferenciaVendasPage />} />
                  <Route path="/dre/plataformas" element={<PlataformasPage />} />
                  <Route path="/dre/controle-geral" element={<ControleGeralPage />} />
                  <Route path="/dre/receita-bruta" element={<ReceitaBrutaPage />} />
                  <Route path="/dre/custos-fixos" element={<CustosFixosPage />} />
                  <Route
                    path="/dre/custos-variaveis"
                    element={<CustosVariaveisPage />}
                  />
                </Route>
                <Route
                  path="/stock"
                  element={<Navigate to="/stock/movimentacoes" replace />}
                />
                <Route path="/fichas-tecnicas" element={<Navigate to="/stock/fichas-tecnicas" replace />} />
                <Route element={<StockLayout />}>
                  <Route path="/stock/inventario" element={<InventoryIndexRedirect />} />
                  <Route
                    element={
                      <StockPurchaseReviewProvider>
                        <InventoryLayout />
                      </StockPurchaseReviewProvider>
                    }
                  >
                  <Route path="/stock/movimentacoes" element={<MovimentacoesPage />} />
                  <Route
                    path="/stock/historico-movimentos"
                    element={<StockMovementHistoryPage />}
                  />
                  <Route
                    path="/stock/contagens"
                    element={
                      <StockCountProvider>
                        <StockCountSessionsListView />
                      </StockCountProvider>
                    }
                  />
                  <Route
                    path="/stock/contagens/:id"
                    element={
                      <StockCountProvider>
                        <StockCountSessionDetailView />
                      </StockCountProvider>
                    }
                  />
                  <Route
                    path="/stock/compras-por-rever"
                    element={
                      <FinancialBaseProvider>
                        <StockPurchaseReviewProvider>
                          <StockPurchaseReviewsListView />
                        </StockPurchaseReviewProvider>
                      </FinancialBaseProvider>
                    }
                  />
                  </Route>
                  <Route path="/stock/stock" element={<StockPage />} />
                  {/* Fichas técnicas (V7): quarta entrada da Gestão de Stock; os endereços antigos continuam a abrir. */}
                  <Route path="/stock/fichas-tecnicas" element={<FichasTecnicasPage />} />
                  <Route path="/stock/pizzas" element={<Navigate to="/stock/fichas-tecnicas" replace />} />
                  {/* Detalhe de uma compra: fora dos separadores do Inventário, em largura total. */}
                  <Route
                    path="/stock/compras-por-rever/:id"
                    element={
                      <FinancialBaseProvider>
                        <StockPurchaseReviewProvider>
                          <StockPurchaseReviewDetailView />
                        </StockPurchaseReviewProvider>
                      </FinancialBaseProvider>
                    }
                  />
                  <Route
                    path="/stock/planeamento"
                    element={
                      <FinancialBaseProvider>
                        <StockPlanningProvider>
                          <PlanningMainView />
                        </StockPlanningProvider>
                      </FinancialBaseProvider>
                    }
                  />
                  <Route
                    path="/stock/planeamento/alertas"
                    element={
                      <StockPlanningProvider>
                        <PlanningAlertsView />
                      </StockPlanningProvider>
                    }
                  />
                  <Route
                    path="/stock/planeamento/lista-compras"
                    element={
                      <StockPlanningProvider>
                        <SuggestedPurchaseListView />
                      </StockPlanningProvider>
                    }
                  />
                  <Route
                    path="/stock/planeamento/historico"
                    element={
                      <StockPlanningProvider>
                        <ForecastHistoryView />
                      </StockPlanningProvider>
                    }
                  />
                </Route>
                <Route
                  path="/angrybox/hr"
                  element={<Navigate to="/hr" replace />}
                />
                {/* RH antigo retirado do menu (2026-10-22): os caminhos antigos abrem o ecrã equivalente do Novo RH. O código
                    antigo só se apaga quando o quiosque existir no Novo RH (ADR-0040, fases 3–4). */}
                <Route path="/hr" element={<Navigate to="/hr/novo" replace />} />
                <Route path="/hr/antigo" element={<Navigate to="/hr/novo" replace />} />
                <Route path="/hr/overview/*" element={<Navigate to="/hr/novo" replace />} />
                <Route path="/hr/people/cargos" element={<Navigate to="/hr/novo/estrutura" replace />} />
                <Route path="/hr/people/documentos" element={<Navigate to="/hr/novo/documentos" replace />} />
                <Route path="/hr/people/*" element={<Navigate to="/hr/novo/pessoas" replace />} />
                <Route path="/hr/employees/*" element={<Navigate to="/hr/novo/pessoas" replace />} />
                <Route path="/hr/schedules" element={<Navigate to="/hr/novo/escalas" replace />} />
                <Route path="/hr/calendar" element={<Navigate to="/hr/novo/escalas" replace />} />
                <Route path="/hr/ferias" element={<Navigate to="/hr/novo/ausencias" replace />} />
                <Route path="/hr/relatorio" element={<Navigate to="/hr/novo/assiduidade" replace />} />
                <Route path="/hr/assiduidade/*" element={<Navigate to="/hr/novo/assiduidade" replace />} />
                <Route path="/hr/pedidos" element={<Navigate to="/hr/novo/pedidos" replace />} />
                <Route path="/hr/historico" element={<Navigate to="/hr/novo/auditoria" replace />} />
                <Route path="/hr/novo/*" element={<NovoRhPage />} />
                <Route element={<CrmLayout />}>
                  <Route path="/crm" element={<CrmDashboardPage />} />
                  <Route path="/crm/customers" element={<CrmCustomersPage />} />
                  <Route
                    path="/crm/customers/:id"
                    element={<CrmCustomerDetailPage />}
                  />
                  <Route path="/crm/parameters" element={<CrmParametersPage />} />
                </Route>
                <Route
                  path="/cash-closings"
                  element={
                    <CashClosingsProvider>
                      <CashClosingsHubView />
                    </CashClosingsProvider>
                  }
                />
                <Route
                  path="/financial/*"
                  element={
                    <FinancialBaseProvider>
                      <InvoicesProvider>
                        <AccountingProvider>
                          <PayableEntriesProvider>
                            <PayableRecurrencesProvider>
                              <BankStatementsProvider>
                                <BankAccountsProvider>
                                  <Routes>
                                    <Route path="cost-centers" element={<CostCentersView />} />
                                    <Route path="suppliers" element={<SuppliersView />} />
                                    <Route path="suppliers/:id" element={<SupplierDetailView />} />
                                    {/* Fase 4: o interruptor da empresa escolhe o novo ecrã ou a página atual (sempre em /anterior). */}
                                    <Route path="invoices/*" element={<InvoicesScreenGate legacy={<InvoicesView />} />} />
                                    <Route path="accounting" element={<AccountingView />} />
                                    <Route
                                      path="sales-declaration"
                                      element={
                                        <SalesDeclarationProvider>
                                          <SalesDeclarationView />
                                        </SalesDeclarationProvider>
                                      }
                                    />
                                    <Route path="payable-entries" element={<PayableEntriesView />} />
                                    {/* Novo desenho (fase 1) com o mesmo interruptor das Faturas; desligado → a página atual. */}
                                    <Route path="recurrences" element={<RecurrencesScreenGate legacy={<RecurrencesMonthlyView />} />} />
                                    <Route path="recurrences/history" element={<RecurrencesView />} />
                                    <Route path="recurrences/monthly/:year/:month" element={<RecurrencesMonthlyView />} />
                                    <Route path="recurrences/:id" element={<RecurrenceDetailView />} />
                                    {/* Conciliação V4 (2026-12-06): novo desenho com o mesmo interruptor por empresa; ?anterior=1 → a página atual. */}
                                    <Route path="bank-statements" element={<NewScreenOr legacy={<BanksView />}><BanksPage /></NewScreenOr>} />
                                    <Route path="bank-statements/banks/:bankId" element={<BankAccountsView />} />
                                    <Route path="bank-statements/banks/:bankId/recurring" element={<RecurringMovementsView />} />
                                    <Route path="bank-statements/banks/:bankId/accounts/:accountId" element={<NewScreenOr legacy={<BankAccountCalendarView />}><AccountPage /></NewScreenOr>} />
                                    <Route path="bank-statements/banks/:bankId/accounts/:accountId/:year/:month" element={<NewScreenOr legacy={<MonthDetailView />}><MonthPage /></NewScreenOr>} />
                                  </Routes>
                                </BankAccountsProvider>
                              </BankStatementsProvider>
                            </PayableRecurrencesProvider>
                          </PayableEntriesProvider>
                        </AccountingProvider>
                      </InvoicesProvider>
                    </FinancialBaseProvider>
                  }
                />
                <Route
                  path="/air-menu"
                  element={
                    <AirMenuProvider>
                      <AirMenuView />
                    </AirMenuProvider>
                  }
                />
                {/* Faturação certificada AT (testes): permissão sales.invoicing, só Admin por omissão. */}
                <Route
                  path="/vendas"
                  element={
                    <InvoicingProvider>
                      <PosProvider>
                        <InvoicingLayout />
                      </PosProvider>
                    </InvoicingProvider>
                  }
                >
                  <Route index element={<Navigate to="emitir" replace />} />
                  <Route path="emitir" element={<IssueDocumentView />} />
                  <Route path="documentos" element={<InvoicingDocumentsView />} />
                  <Route path="series" element={<InvoicingSeriesView />} />
                  <Route path="saft" element={<SaftExportView />} />
                  <Route path="produtos" element={<PosProductsView />} />
                  <Route path="caixa" element={<PosSettingsView />} />
                  {AT_WEBSERVICE_ENABLED && <Route path="at" element={<AtCommunicationView />} />}
                </Route>
                {/* Protótipo do novo Financeiro (só Admin, dados fictícios, sem entrada no menu). */}
                <Route element={<FinanceV2Layout />}>
                  <Route path="/prototipo/financeiro" element={<Navigate to="/prototipo/financeiro/faturas" replace />} />
                  <Route path="/prototipo/financeiro/faturas" element={<FinanceV2InvoicesPage />} />
                  <Route path="/prototipo/financeiro/faturas/rever/:id" element={<FinanceV2ReviewPage />} />
                  <Route path="/prototipo/financeiro/faturas/:id" element={<FinanceV2InvoiceSheetPage />} />
                  <Route path="/prototipo/financeiro/a-pagar" element={<FinanceV2PayablesPage />} />
                  <Route path="/prototipo/financeiro/emprestimos" element={<LoansProvider><LoansPage /></LoansProvider>} />
                  <Route element={<FinanceV2SettingsLayout />}>
                    <Route path="/prototipo/configuracoes" element={<Navigate to="/prototipo/configuracoes/categorias" replace />} />
                    <Route path="/prototipo/configuracoes/categorias" element={<FinanceV2SettingsCategoriesPage />} />
                    <Route path="/prototipo/configuracoes/faturas" element={<FinanceV2SettingsInvoicesPage />} />
                    <Route path="/prototipo/configuracoes/contabilidade" element={<FinanceV2SettingsAccountingPage />} />
                    <Route path="/prototipo/configuracoes/ramo" element={<FinanceV2SettingsBranchPage />} />
                  </Route>
                </Route>
                <Route
                  path="/analise-vendas"
                  element={
                    <SalesAnalysisProvider>
                      <SalesAnalysisView />
                    </SalesAnalysisProvider>
                  }
                />
                <Route
                  path="/vendus"
                  element={
                    <VendusProvider>
                      <VendusView />
                    </VendusProvider>
                  }
                />
                <Route
                  path="/empresa"
                  element={
                    <OrganizationProvider>
                      <CompanyStructureLayout />
                    </OrganizationProvider>
                  }
                >
                  <Route index element={<OrganizationProfileView />} />
                  <Route path="locais" element={<LocationsAdminView />} />
                  <Route
                    path="calendario"
                    element={
                      <CalendarProvider>
                        <CalendarView />
                      </CalendarProvider>
                    }
                  />
                  <Route
                    path="documentos"
                    element={
                      <DocumentsProvider>
                        <CompanyDocumentsView />
                      </DocumentsProvider>
                    }
                  />
                </Route>
                <Route path="/admin/users" element={<AccessProvider><UsersView /></AccessProvider>} />
                <Route path="/admin/users/:userId" element={<AccessProvider><UserEditorView /></AccessProvider>} />
                <Route path="/admin/access-profiles" element={<AccessProvider><ProfilesView /></AccessProvider>} />
                <Route path="/admin/location-tokens" element={<LocationCredentialsAdminView />} />
                <Route path="/configuracoes/integracoes" element={<IntegrationsPage />} />
                <Route
                  path="/configuracoes/integracoes/faturas-por-email"
                  element={
                    <InvoicesProvider>
                      <EmailIntakeSettingsView />
                    </InvoicesProvider>
                  }
                />
              </Routes>
            </AppMain>
          </div>
          </SidebarProvider>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}
