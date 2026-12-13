export const eventLabel = (
  action: string,
  mode: "demo" | "production" | undefined,
) =>
  ({
    created: "订单已创建",
    paid: mode === "production" ? "付款成功" : "模拟付款成功",
    shipped: mode === "production" ? "已发货" : "已模拟发货",
    received: "包裹已确认收货",
    warehouseReassigned: "已改派待发商品",
    completed: "已确认收货",
    cancelled: "已取消",
    afterSaleRequested: "已提交售后",
    requested: "售后已申请",
    approve: "审核通过",
    reject: "申请已拒绝",
    returning: "已提交退货单号",
    receive: "管理员已确认退货收货",
    refund: mode === "production" ? "退款完成" : "模拟退款完成",
  })[action] ?? action;
