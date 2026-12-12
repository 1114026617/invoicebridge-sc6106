# InvoiceBridge — 中小企业应收账款融资 DApp

InvoiceBridge 是用于 SC6106 课程演示的测试网原型。供应商提交发票摘要和融资申请，审核员核对发票资料后批准，资金池提供测试 mUSDC；放款、还款、违约、准备金和审计事件由智能合约记录。所有金额均为无真实价值的测试代币。

## 核心流程

1. 供应商连接 MetaMask，填写发票号、买方名称、票面金额和到期日。API 保存元数据；链上仅保存由供应商钱包、买方名称和发票号生成的指纹。
2. 供应商申请不高于票面金额的预支。合约阻止同一指纹被重复融资；未放款的申请被取消或拒绝后可以重提。
3. 审核员在队列中比对发票元数据和外部凭证，然后批准或拒绝。页面要求融资额不高于票面金额。合约通过角色权限限制审批。
4. 供应商按风险档位缴纳保证金，资金池放款。供应商在买方结算后偿还预支和利息；逾期违约时先用保证金，再用准备金，最后由资金池承担损失。
5. 审计员可查看链上事件、状态、角色和资金池指标。

系统由 Solidity/OpenZeppelin 合约、Express API、SQLite/PostgreSQL、React/Vite、ethers v6 和基于合成企业经营数据的逻辑回归组成。评分只影响融资档位；发票真实性和买方付款能力仍需人工核验。

## 本地启动

需要 Node.js 20.11+、npm、MetaMask。若要重新训练合成评分模型，还需 Python 3.10+ 与 NumPy；正常运行使用仓库内已导出的模型。分别在终端执行：

```text
npm run setup
npm run build:contracts
npm test
cd backend && npm test
```

```text
# 终端 1（保持运行）
npm run node
```

```text
# 终端 2
npm run deploy:local
npm run seed:local
npm run local:env
```

```text
# 终端 3
cd backend
npm start
```

```text
# 终端 4
cd frontend
npm run dev
```

浏览器打开 [http://127.0.0.1:5173/](http://127.0.0.1:5173/)。MetaMask 网络 RPC 为 `http://127.0.0.1:8546`，Chain ID 为 `31338`。本地 Hardhat 节点打印的账户仅供本机测试，不能用于真实资金。

演示账户：#0 管理员、#1 发票审核员、#2 审计员、#4/#5 资金提供者、#6–#11 演示供应商。#8 有一笔待审核的合成发票，审核队列可看到发票详情。新钱包可使用测试代币领取按钮。所有演示数据都是合成的。

## 验证

- `npm run build:contracts`：编译合约并导出 ABI。
- `npm test`：合约状态机、权限、重复融资和资金守恒测试。
- `cd backend && npm test`：认证、发票 API、隐私、重试、模型输出测试。
- `npm run test:gas`：重新生成 [gas 报告](docs/gas-report.txt)。
- `node scripts/smoke-invoice.cjs`：要求本地链、API 和演示数据已启动；执行发票提交到还款的端到端测试。

当前证据见 [测试记录](docs/TESTING.md)，设计和信任边界见 [架构说明](docs/ARCHITECTURE.md)，报告写作提纲见 [SC6106 报告草稿](docs/SC6106_REPORT_DRAFT.md)。

## 原型边界

发票元数据由供应商自报；当前系统没有上传原始票据、买方签名确认或接入企业登记/银行流水。链上指纹只能阻止同一规范化引用被重复使用，无法证明票据真实，也无法阻止伪造不同编号。供应商承担还款义务，这是有追索权的应收账款预支原型。合成数据模型的 AUC 不能作为真实企业的预测能力证据。公开测试网与云部署须另行部署新合约，并记录新的交易地址与可访问 URL；本仓库中的本地部署不等于公开部署。

