// 演讲、目录、提词和讲稿共用这份数据。复制一页后先改 id，调整顺序只需移动数组元素。
// TALK 中 title / subtitle / speaker / event 用于标题和工具栏，date / time 用于讲稿。
// budgetSeconds 为整场秒数上限，默认 1200。可选 brand: { logo: 'assets/placeholder-logo.svg', text: '团队名称' }。
// 页字段：id 为唯一英文锚点，chapter 为章名，seconds 为本页秒数，layout 为版式名，title 用于页眉和目录。
// dark: true 固定深色，false 跟随全局主题。opener / cover / end 默认深色，不显示公共页眉。
// say 写能直接念的原话，do 写动作和停顿，next 写通往下一页的最后一句，末页留空显示 QA。
// data 只写纯文本和相对 site/ 的素材路径，不写 HTML。图可加 alt。列表项、before / after 和链接可加 step。
// step 从 1 连续递增，同号同时出现。省略或 0 表示常显。data.step 控制主要文字或整组列表。
// 版式示例（下方常量均为可替换的路径，logo 省略时取名称首字）：
// opener     { src, poster, label: '播放', hint: '有声', caption: '提示', step: 1 }  // step 控制可选字幕
// cover      { event, headline, highlight, subtitle, speaker, role, avatar, image, alt }  // 右图可省
// end        { headline, highlight, text, links: [{ label, href: '#cover' }], qr, qrLabel }  // 链接和二维码可省
// profile    { avatar, name, bio, platforms: [{ logo, name, value, unit, step: 1 }] }
// statement  { quote, highlight, points: [{ text, step: 1 }] }
// logoWall   { items: [{ logo, name, text }] }
// peopleCards { items: [{ avatar, name, text, image, alt }] }
// compare    { before: { src, label, text }, after: { src, label, text, step: 1 } }
// carousel3d { items: [{ src, label }] }  // 建议 3–5 张
// rounds     { items: [{ src, label, text, selected: true }] }
// phoneShots { items: [{ src, label }] }  // 1–3 张
// videoStage { src, poster, label, heading, text, playAt: 1 }  // 省略 playAt 自动静音播放，step 控制说明
// pipeline   { text, items: [{ label, text }] }
// barStats   { value, label, items: [{ label, value, percent: 50 }] }  // percent 为 0–100 的条长
// checklist  { items: [{ label, text }] }

export const TALK = {
  title: '示例：如何用 AI 把一个小产品做完并发布',
  subtitle: '从一段会议记录到一份可交付的清单',
  speaker: '你的名字',
  event: '示例分享',
  date: '示例日期',
  time: '示例时间',
  budgetSeconds: 1200,
};

const avatar = 'assets/placeholder-avatar.svg';
const logo = 'assets/placeholder-logo.svg';
const wide = 'assets/placeholder-16x9.svg';
const shot = 'assets/placeholder-4x3.svg';
const square = 'assets/placeholder-1x1.svg';
const phone = 'assets/placeholder-phone.svg';

export const SLIDES = [
  {
    id: 'opener', chapter: '开场', seconds: 15, layout: 'opener', title: '开场短片',
    data: {
      src: 'assets/placeholder-opener.mp4', poster: 'assets/placeholder-opener-poster.jpg',
      label: '播放开场片', hint: '有声 · 8 秒 · 空格暂停或继续',
    },
    say: '请大家想一想，上次开完会，你花了多久才把待办事项发出去？',
    do: '按右键播放有声短片，结束后再按一次进入封面。',
    next: '今天我们就从散会后的这几分钟讲起。',
  },
  {
    id: 'cover', chapter: '开场', seconds: 30, layout: 'cover', title: TALK.title,
    data: {
      event: TALK.event, headline: '如何用 AI 把一个小产品', highlight: '做完并发布',
      subtitle: TALK.subtitle, speaker: TALK.speaker, role: '产品设计与开发', avatar, image: shot, alt: '示例产品概览',
    },
    say: '大家好，我是你的名字。今天我会用一个虚构的例子，带大家走一遍从想法到发布的过程。',
    do: '面向观众，指向右侧的产品示意图。',
    next: '先说说我为什么会选这个题目。',
  },
  {
    id: 'profile', chapter: '开场', seconds: 35, layout: 'profile', title: '我的工作从整理记录开始',
    data: { name: TALK.speaker, avatar, bio: '喜欢把每天重复做的事，变成顺手的小工具。', platforms: [
      { name: '示例笔记', value: '10', unit: '篇示例', logo },
      { name: '原型库', value: '5', unit: '个示例', step: 1 },
      { name: '试用区', value: '2', unit: '组示例', step: 1 },
    ] },
    say: '每次开完会，我都得重读一遍记录，找出谁答应了什么。这些示例笔记里，最难处理的是没人认领的事。',
    do: '按一次右键，展示两组试用材料的来源。',
    next: '如果只给自己一个下午，应该先做哪一件事？',
  },
  {
    id: 'scope', chapter: '方法', seconds: 65, layout: 'statement', title: '给第一版划一条线',
    data: { quote: '散会后，', highlight: '只用改一张清单。', points: [
      { text: '贴入记录', step: 1 }, { text: '核对负责人', step: 2 }, { text: '复制清单', step: 3 },
    ] },
    say: '我的目标是让记录员贴入一段文字，核对负责人，然后直接把清单复制走。日历提醒可以等一等。',
    do: '每讲一个动作按一次右键。第三步出现后停顿。',
    next: '接下来我把这句话交给 AI，看看哪里还说得不够清楚。',
  },
  {
    id: 'pipeline', chapter: '方法', seconds: 65, layout: 'pipeline', title: '把一句需求拆成四个动作',
    data: { text: '先拿一段记录，手写一份自己愿意发出去的结果。', items: [
      { label: '准备样本', text: '写下两件已认领的事，留一件无人认领。' },
      { label: '约定格式', text: '每行只放任务、负责人和日期。', step: 1 },
      { label: '生成初稿', text: '请 AI 标出缺失字段。', step: 2 },
      { label: '人工核对', text: '逐行对照原文，删掉推测。', step: 3 },
    ] },
    say: '我先手写标准答案。记录里没有说谁来做的那件事，标准答案就写待确认。现在我们有办法判断生成结果对不对了。',
    do: '按顺序展示四步，读出“待确认”。',
    next: '有了标准答案，选工具就简单多了。',
  },
  {
    id: 'tools', chapter: '方法', seconds: 45, layout: 'logoWall', title: '每件工具只承担一个任务',
    data: { items: [
      { name: '样本库', text: '保存虚构记录', logo }, { name: '对话工具', text: '找出缺失字段' },
      { name: '画板', text: '比较页面草图' }, { name: '编辑器', text: '实现复制动作', step: 1 },
      { name: '测试台', text: '回放边界样本', step: 1 }, { name: '反馈箱', text: '收集试用问题', logo, step: 1 },
    ] },
    say: '一开始，只要能保存样本、对话和画草图就够了。等复制动作能跑起来，我才加上测试和反馈入口。',
    do: '先指第一行，按一次右键再讲第二行。',
    next: '下一步，我需要两个人帮我看同一份结果。',
  },
  {
    id: 'people', chapter: '方法', seconds: 55, layout: 'peopleCards', title: '让记录的人和接任务的人各试一次',
    data: { items: [
      { name: '示例人物 A', avatar, text: '记录员想知道，原话还能找回来吗？', image: wide, alt: '原文与清单并排' },
      { name: '示例人物 B', avatar, text: '执行人想知道，哪一行需要我确认？', image: wide, alt: '待确认行示例', step: 1 },
    ] },
    say: '记录员希望对照原话，执行人只想找到自己的任务。同一张清单，要让两个人都能读懂。',
    do: '展示第二张人物卡，邀请观众选一个角色。',
    next: '带着这两个问题，我们打开示例产品。',
  },
  {
    id: 'compare', chapter: '案例', seconds: 70, layout: 'compare', title: '示例产品把原话留在清单旁边',
    data: {
      before: { src: wide, label: '初稿', text: '回到上一页才能核对原文' },
      after: { src: wide, label: '改稿', text: '点一行就能找到对应的原话', step: 1 },
    },
    say: '第一版生成完就把原文藏起来了。记录员发现一句话不太对，只能退回去找。我把原文放回左侧，点一行就能对照。',
    do: '先请观众猜初稿的问题，再揭示右图。',
    next: '还有几个不太顺利的时刻，也得画出来。',
  },
  {
    id: 'states', chapter: '案例', seconds: 45, layout: 'carousel3d', title: '四个画面讲清一次操作',
    data: { items: ['等待输入', '正在提取', '缺少负责人', '清单已复制'].map(label => ({ src: shot, label })) },
    say: '请看第三张图。缺少负责人的时候，用户可以继续编辑。要是直接拦住，记录员还得回去找人。',
    do: '让四张图轮播一遍，鼠标移到图片上暂停。',
    next: '待确认这几个字应该放在哪里？',
  },
  {
    id: 'rounds', chapter: '案例', seconds: 60, layout: 'rounds', title: '三轮试排，选一个最容易找到的位置',
    data: { items: [
      { src: square, label: '第一轮', text: '顶部提醒容易错过' },
      { src: square, label: '第二轮', text: '弹窗打断了输入', step: 1 },
      { src: square, label: '第三轮', text: '空字段旁直接提示', selected: true, step: 2 },
    ] },
    say: '我请 AI 把同一条提示放在三个位置。最后选了字段旁边。读到空白的那一刻，手指就能点进去补。',
    do: '依次揭示另两轮，指向选中标记。',
    next: '在小屏幕上，这个位置还好找吗？',
  },
  {
    id: 'mobile', chapter: '案例', seconds: 50, layout: 'phoneShots', title: '在手机上走完同一条路径',
    data: { items: [
      { src: phone, label: '贴入一段话' }, { src: phone, label: '补上负责人', step: 1 },
      { src: phone, label: '复制到剪贴板', step: 2 },
    ] },
    say: '在手机上，我把左右对照改成点按展开。补完负责人，键盘收起，复制按钮又回到拇指够得到的地方。',
    do: '依次展示三张截图，用手势模拟点击。',
    next: '接下来连起来看一遍。',
  },
  {
    id: 'demo', chapter: '案例', seconds: 40, layout: 'videoStage', title: '示例产品的一次完整操作',
    data: { src: 'assets/placeholder-clip.mp4', poster: 'assets/placeholder-clip-poster.jpg',
      label: '示例录屏 · 无声', heading: '留意最后一步', text: '复制后保留原清单，方便继续校对。', playAt: 1, step: 1 },
    say: '请留意复制后页面停在哪儿。刚才的清单还在，发现少写一行也可以接着改。',
    do: '按右键开始播放。讲完后按左键可回到海报。',
    next: '光看我操作还不够，再看试用记录。',
  },
  {
    id: 'stats', chapter: '案例', seconds: 55, layout: 'barStats', title: '从哪一步开始有人停下来？',
    data: { value: '10', label: '次虚构试用 · 示例数据', items: [
      { label: '贴入记录', value: '10 次', percent: 100 },
      { label: '完成核对', value: '6 次', percent: 60, step: 1 },
      { label: '复制清单', value: '5 次', percent: 50, step: 2 },
    ] },
    say: '这是一组虚构数据。假设十次试用里只有六次完成了核对，我会先回看停下来的四次，看看他们当时在找什么。',
    do: '依次显示数据条，强调数字仅用来演示读法。',
    next: '如果他们都在找原文，下一版该改什么？',
  },
  {
    id: 'feedback', chapter: '案例', seconds: 50, layout: 'statement', dark: true, title: '把一次犹豫写成下一轮测试',
    data: { quote: '找不到原话，', highlight: '就把入口摆出来。', points: [
      { text: '显示“查看原文”', step: 1 }, { text: '用同一段记录复测', step: 2 },
    ] },
    say: '我会把藏在图标背后的操作改成查看原文四个字，再请人用同一份材料试一次。这一回，我只观察他能不能找到入口。',
    do: '停顿后逐项揭示改动和验证办法。',
    next: '这个问题解决后，就可以准备发布了。',
  },
  {
    id: 'check', chapter: '收尾', seconds: 60, layout: 'checklist', title: '发布前，换一台设备再走一遍',
    data: { items: [
      { label: '入口', text: '从分享链接打开，能看到一份示例。' },
      { label: '核心动作', text: '用示例生成清单，复制后粘贴核对。', step: 1 },
      { label: '异常情况', text: '删除负责人，确认页面提示待补。', step: 2 },
      { label: '反馈', text: '提交一条测试意见，确认能收到。', step: 3 },
    ] },
    say: '我会借一台没有登录过的设备，从分享链接开始，做完清单上的四件事。最后一件是给自己发条反馈，试试能不能收到。',
    do: '逐条读完，停留几秒方便观众拍照。',
    next: '最后，给你一个今天就能试的小练习。',
  },
  {
    id: 'end', chapter: '收尾', seconds: 30, layout: 'end', title: '谢谢，欢迎提问',
    data: { headline: '选一件重复的小事，', highlight: '今天就试一次。', text: '谢谢，欢迎提问。',
      links: [{ label: '回看发布清单', href: '#check' }, { label: '回到封面', href: '#cover', step: 1 }] },
    say: '回去以后，选一件你每周都会重复的小事，写一份满意的结果给 AI 看。大家想先试哪一件？',
    do: '显示回看链接，留出提问时间。需要时打开讲稿查看答疑预案。',
    next: '',
  },
];

export const QA = [
  ['没有现成的会议记录怎么办？', '先编三句话，分别写清任务、日期，再故意漏掉一个负责人。'],
  ['什么时候可以发布第一版？', '请一位没看过演示的人从入口走到复制。观察他卡在哪里，再决定还需要改什么。'],
];
