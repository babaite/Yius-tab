const LAST_SYNCED=1796048400000;

export const syncScenarios=[
 {id:'sync-disabled',label:'同步未开启',group:'同步状态',state:{state:'disabled'},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-checking',label:'正在检查网盘',group:'同步状态',state:{state:'checking'},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-working',label:'正在同步',group:'同步状态',state:{state:'syncing'},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-complete',label:'同步完成',group:'同步状态',state:{state:'synced',lastSynced:LAST_SYNCED,connectionTest:{reachable:true,latencyMs:88}},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-pending',label:'等待同步',group:'同步状态',state:{state:'pending',lastSynced:LAST_SYNCED},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-offline',label:'没有网络',group:'异常情况',state:{state:'offline',errorKey:'syncOffline'},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-503',label:'网盘返回 503',group:'异常情况',state:{state:'error',errorKey:'syncNetworkFailure',errorCode:'3-consecutive',connectionTest:{reachable:false,latencyMs:61}},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-auth',label:'账号或密码错误',group:'异常情况',state:{state:'error',errorKey:'syncAuth',paused:true},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-unsupported',label:'网盘不支持安全写入',group:'异常情况',state:{state:'error',errorKey:'syncUnsupported',paused:true},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-invalid-data',label:'网盘文件损坏',group:'异常情况',state:{state:'error',errorKey:'syncInvalidData',paused:true},expectedButtons:['立即同步','检查网盘连接']},
 {id:'sync-remote-reset',label:'云端记录不一致',group:'冲突处理',state:{state:'error',errorKey:'syncRemoteReset',errorCode:'reset-prefix-mismatch',paused:true},expectedButtons:['保留本地','保留云端']},
 {id:'sync-conflict-one',label:'1 项本地与云端冲突',group:'冲突处理',state:{state:'conflict',conflictCount:1,paused:true},expectedButtons:['保留本地','保留云端']},
 {id:'sync-conflict-many',label:'32 项本地与云端冲突',group:'冲突处理',state:{state:'conflict',conflictCount:32,paused:true},expectedButtons:['保留本地','保留云端']},
 {id:'sync-delete-guard',label:'删除数量超过安全上限',group:'异常情况',state:{state:'deleteGuard',pendingDeletes:18,deleteLimit:5,paused:true},expectedButtons:['立即同步','检查网盘连接']}
];

export const iconScenarios=[
 {id:'icon-loading',label:'浮窗加载中',group:'图标来源',branch:'app-store',mode:'loading',expectedSpinner:true,expectedCandidates:0},
 {id:'icon-website',label:'网站图标候选',group:'图标来源',branch:'website',mode:'results',expectedSpinner:false,expectedCandidates:4},
 {id:'icon-third-party-empty',label:'第三方来源无结果',group:'图标来源',branch:'third-party',mode:'empty',expectedSpinner:false,expectedCandidates:0},
 {id:'icon-app-store',label:'App Store 候选',group:'图标来源',branch:'app-store',mode:'app-store',expectedSpinner:false,expectedCandidates:3},
 {id:'icon-timeout',label:'图标请求超时',group:'图标来源',branch:'website',mode:'error',expectedSpinner:false,expectedCandidates:0}
];

export const scenarios=[...syncScenarios,...iconScenarios];
export function scenarioById(id){return scenarios.find(scenario=>scenario.id===id)||scenarios[0];}
