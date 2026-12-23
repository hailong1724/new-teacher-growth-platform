import { openGoals } from "./growth";

// 交接评语只在导师浏览器内选例子，不拼入任何公开字段。没有匹配项时由导师自行填写。
const examples = [
  {
    match: /接班|接替|班级交接/,
    title: "接班前核对进度和下一步",
    practice: "和原带班老师核对上到哪里、下一课要接着做什么、还有哪些约定要跟进。用自己的话复述一次。",
    criterion: "能说清下节课的起点，并和交接人确认待办事项由谁、何时跟进。记录时不用填写学生姓名。",
  },
  {
    match: /家长|课后反馈|课后服务/,
    title: "用课堂细节和家长沟通",
    practice: "和导师模拟一次课后沟通。先讲学生做到了什么，再商量下一步怎样练习。",
    criterion: "能说出具体的学习表现、下一步行动和回访时间。",
  },
  {
    match: /提问|追问|问答|互动|理解检查/,
    title: "用追问了解学生的想法",
    practice: "选一个关键问题，等学生说完后，顺着回答追问“你是怎么想到的？”",
    criterion: "能复述学生的思路，并根据回答决定继续讲解还是换一个例子。",
  },
  {
    match: /课堂组织|指令|秩序|控场|活动切换/,
    title: "让学生听懂活动的第一步",
    practice: "把活动拆成小步骤，先示范第一步，再请学生复述后开始。",
    criterion: "观察学生能否独立开始。如果仍有困惑，换一种说法再确认。",
  },
  {
    match: /备课|知识点|讲解|教学内容/,
    title: "把一个易错点讲清楚",
    practice: "和导师选一个容易混淆的知识点，准备一组对比例子并讲给对方听。",
    criterion: "能解释两种情况的区别，再请对方用一个新例子说出判断依据。",
  },
];

export function practiceExample(internal: string) {
  const example = examples.find(item => item.match.test(internal));
  if (!example) return undefined;
  const { title, practice, criterion } = example;
  return { title, practice, criterion };
}

export function orderedPractice<T extends {status: string; dueDate: string}>(goals: T[], self: boolean) {
  const priority = (g: T) => Number((g.status === "待验证") === self);
  return goals.filter(g => openGoals.includes(g.status))
    .sort((a, b) => priority(a) - priority(b) || a.dueDate.localeCompare(b.dueDate));
}
