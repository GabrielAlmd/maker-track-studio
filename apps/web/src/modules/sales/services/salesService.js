import api from '../../../services/api';

export const getSalesOrders = async (params) => {
  const response = await api.get('/sales-orders', { params });
  return response.data;
};

export const getSalesSummary = async () => {
  const response = await api.get('/sales/summary');
  return response.data;
};

export const getSalesOrder = async (id) => {
  const response = await api.get(`/sales-orders/${id}`);
  return response.data;
};

export const getOrderAcceptance = async (id, source) => {
  const { data: revision } = await api.get(`/v2/business/orders/${id}`);
  if (source === 'quick_sale') return { revision, document: null };
  const { data: document } = await api.get(`/v2/business/proposals/${revision.proposal_id}/document`, {
    params: { revision: revision.proposal_revision },
  });
  return { revision, document };
};

export const createSalesOrder = async (data) => {
  const response = await api.post('/sales-orders', data);
  return response.data;
};

export const updateSalesOrder = async (id, data) => {
  const response = await api.put(`/sales-orders/${id}`, data);
  return response.data;
};

export const updateSalesOrderStatus = async (id, data) => {
  const response = await api.put(`/sales-orders/${id}/status`, data);
  return response.data;
};

export const deleteSalesOrder = async (id) => {
  await api.delete(`/sales-orders/${id}`);
};

export const getSalesChannels = async (state = 'active') => {
  const response = await api.get('/sales-channels', { params: { state } });
  return response.data;
};

export const createSalesChannel = async (data) => {
  const response = await api.post('/sales-channels', data);
  return response.data;
};

export const getSalesOrderAllocations = async (id) => {
  const response = await api.get(`/sales-orders/${id}/allocations`);
  return response.data;
};

export const replaceSalesOrderAllocations = async (id, allocations, revision, options) => {
  const request = revision === undefined ? { allocations } : { allocations, expected_revision: revision };
  const response = await api.put(`/sales-orders/${id}/allocations`, request, ...(options ? [options] : []));
  return response.data;
};

export const getCompatiblePrintJobs = async (modelId, params = {}) => {
  const response = await api.get('/print-jobs', {
    params: { page: 1, pageSize: 100, sort: 'date', direction: 'desc', ...params, legacy_model_id: modelId },
  });
  return response.data;
};

export const getPrintJobAllocations = async (id) => {
  const response = await api.get(`/print-jobs/${id}/allocations`);
  return response.data;
};

export const getOrderProduction = async (id) => {
  const { data } = await api.get(`/v2/business/orders/${id}/production`, { localizedError: true });
  return data;
};

export const getOrderProductionSources = async (id, lineId, after) => {
  const { data } = await api.get(`/v2/business/orders/${id}/production/sources`, {
    params: { line_id: lineId, after }, localizedError: true,
  });
  return data;
};

export const saveOrderProduction = async (id, revision, links, options) => {
  const { data } = await api.put(`/v2/business/orders/${id}/production`, {
    expected_revision: revision, links,
  }, { localizedError: true, ...options });
  return data;
};

export const getOrderProductionPlan = async (orderId, lineId) => {
  const { data } = await api.get(`/v2/business/orders/${orderId}/production/lines/${lineId}/plan`, { localizedError: true });
  return data;
};

export const createOrderProductionJob = async (plan, production, options) => {
  const { data } = await api.post(`/v2/business/orders/${plan.order_id}/production/lines/${plan.line_id}/jobs`, {
    expected_revision: plan.revision, production,
  }, { localizedError: true, ...options });
  return data;
};
