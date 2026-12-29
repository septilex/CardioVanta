"""The question answering of QASystemOnMedicalKG by Liu Huanyong, https://github.com/liuhuanyong/QASystemOnMedicalKG
(version 643eccb). The project has no licence file: used with its owner's permission, given to CardioVanta's author.

The three classes are his: QuestionClassifier finds what a question names and asks, QuestionPaser turns that into graph
queries, AnswerSearcher runs them and writes the sentence. None of his medical data is used. Changed for CardioVanta, 29
December 2026:
- his Chinese word lists, asking words and sentences are English; words are matched whole, as English has spaces;
- the names and the links come from our own fact map (src/content/facts.json). "Food" is what is good or bad for the heart;
- the two tools he uses, a word finder (ahocorasick) and a graph database (Neo4j), are the small stand-ins below, which our
  online server can run;
- each illness gets its own answer (his code put two illnesses under the first one's name), a list is said five at a time
  and in a fixed order, and "leads to" is followed forwards only;
- added like the others: where in the heart an illness is (disease_department).
"""
import json
import re
from collections import defaultdict
from pathlib import Path

FACTS = Path(__file__).resolve().parents[3] / 'src' / 'content' / 'facts.json'
AT_ONCE = 5


# ---- stand-ins for ahocorasick and Neo4j ----

def clean(sent):
    return ' '.join(re.sub(r"[^a-z0-9' -]+", ' ', sent.lower().replace('\u2019', "'")).split())


def whole(wd, sent):
    return re.search(r'(?<![a-z0-9-])' + re.escape(wd) + r'(?![a-z0-9-])', sent) is not None


class Automaton:
    def __init__(self):
        self.words = []

    def add_word(self, word, value):
        self.words.append((word, value))

    def make_automaton(self):
        self.words.sort()

    def iter(self, sent):
        return [(0, value) for word, value in self.words if whole(word, sent)]


class Graph:
    """Answers the queries QuestionPaser writes, and no others, from the fact map."""
    LINKS = {'has_symptom': ['sign'], 'need_check': ['test'], 'common_drug': ['treat'], 'recommand_drug': [], 'acompany_with': ['leads'],
             'do_eat': ['prevent'], 'recommand_eat': [], 'no_eat': ['risk', 'cause'], 'belongs_to': ['where'],
             'cause': ['cause'], 'prevent': ['prevent'], 'cure_way': ['treat'], 'easy_get': ['risk'], 'cure_lasttime': [], 'cured_prob': [], 'desc': []}
    RELATION = re.compile(r"MATCH \(m:Disease\)-\[r:(\w+)\]->\(n:\w+\) where ([mn])\.name = '(.+)' return m\.name, r\.name, n\.name")
    PROPERTY = re.compile(r"MATCH \(m:Disease\) where m\.name = '(.+)' return m\.name, m\.(\w+)")

    def __init__(self, facts):
        self.things = facts['things']
        self.facts = facts['facts']
        self.pages = facts['pages']
        self.ids = {name: id for id, thing in self.things.items() for name in thing['also']}
        self.rows = []

    def run(self, query):
        found = self.RELATION.fullmatch(query)
        link, side, name = found.groups() if found else (None, 'm', None)
        if not found:
            name, link = self.PROPERTY.fullmatch(query).groups()
        wanted = self.ids[name]
        self.rows, seen = [], set()
        for fact in self.facts:
            if fact['link'] not in self.LINKS[link]:
                continue
            for to in fact['to']:
                if wanted != (fact['from'] if side == 'm' else to) or (fact['from'], to) in seen:
                    continue
                seen.add((fact['from'], to))
                value = self.things[to]['name']
                row = {'m.name': self.things[fact['from']]['name'], 'm': fact['from'], 'n': to, 'page': fact['page'], 'note': fact.get('note'), 'now': fact.get('now', False)}
                row.update({'r.name': link, 'n.name': value} if found else {'m.' + link: [value] if link == 'cure_way' else value})
                self.rows.append(row)
        return self

    def data(self):
        return self.rows


# ---- QASystemOnMedicalKG ----

class QuestionClassifier:
    def __init__(self, words):
        # 加载特征词
        self.disease_wds = words['condition']
        self.check_wds = words['test']
        self.drug_wds = words['treatment']
        self.food_wds = words['habit'] + words['risk']
        self.symptom_wds = words['sign']
        self.region_words = set(self.disease_wds + self.check_wds + self.drug_wds + self.food_wds + self.symptom_wds)
        self.deny_words = ['cause', 'causes', 'caused', 'risk', 'bad', 'worse', 'harm', 'harms', 'lead to', 'leads to', 'raise', 'raises', 'increase', 'increases', 'more likely', 'avoid', 'not']
        # 构造领域actree
        self.region_tree = self.build_actree(list(self.region_words))
        # 构建词典
        self.wdtype_dict = self.build_wdtype_dict()
        # 问句疑问词
        self.symptom_qwds = ['symptom', 'symptoms', 'sign', 'signs', 'feel', 'feels']
        self.cause_qwds = ['cause', 'causes', 'caused', 'causing', 'reason', 'reasons', 'why', 'come from', 'comes from', 'brings on', 'trigger', 'triggers']
        self.acompany_qwds = ['complication', 'complications', 'lead to', 'leads to', 'untreated', 'not treated', 'danger', 'dangers', 'dangerous']
        self.food_qwds = ['eat', 'eating', 'diet', 'food', 'foods', 'drink', 'drinking', 'meal', 'meals', 'salt']
        self.drug_qwds = ['medicine', 'medicines', 'medication', 'medications', 'drug', 'drugs']
        self.prevent_qwds = ['prevent', 'prevents', 'prevented', 'preventing', 'prevention', 'avoid', 'avoided', 'avoiding', 'protect against', 'lower the risk', 'reduce the risk', 'lower the chance', 'reduce the chance']
        self.lasttime_qwds = ['how long', 'how many days', 'how many weeks', 'last']
        self.cureway_qwds = ['treat', 'treats', 'treated', 'treating', 'treatment', 'treatments', 'therapy', 'therapies', 'cure', 'cured', 'fix', 'fixed']
        self.cureprob_qwds = ['curable', 'chance of recovery', 'survive', 'survival']
        self.easyget_qwds = ['who', 'risk', 'risks', 'risk factor', 'risk factors', 'likely', 'chance', 'chances']
        self.check_qwds = ['test', 'tests', 'tested', 'check for', 'diagnose', 'diagnosed', 'diagnosis', 'detect', 'detected', 'find', 'find out', 'found', 'scan', 'scans']
        self.belong_qwds = ['which part', 'what part', 'where']
        self.cure_qwds = ['used for', 'used to', 'good for', 'bad for', 'help', 'helps', 'treat', 'treats', 'prevent', 'prevents', 'disease', 'diseases', 'illness', 'illnesses', 'problem', 'problems', 'condition', 'conditions', 'look for', 'show', 'measure']

        return

    '''分类主函数'''
    def classify(self, question):
        data = {}
        medical_dict = self.check_medical(question)
        if not medical_dict:
            return {}
        data['args'] = medical_dict
        #收集问句当中所涉及到的实体类型
        types = []
        for type_ in medical_dict.values():
            types += type_
        question_type = 'others'

        question_types = []

        # 症状
        if self.check_words(self.symptom_qwds, question) and ('disease' in types):
            question_type = 'disease_symptom'
            question_types.append(question_type)

        if self.check_words(self.symptom_qwds, question) and ('symptom' in types):
            question_type = 'symptom_disease'
            question_types.append(question_type)

        # 原因
        if self.check_words(self.cause_qwds, question) and ('disease' in types):
            question_type = 'disease_cause'
            question_types.append(question_type)
        # 并发症
        if self.check_words(self.acompany_qwds, question) and ('disease' in types):
            question_type = 'disease_acompany'
            question_types.append(question_type)

        # 推荐食品
        if self.check_words(self.food_qwds, question) and 'disease' in types:
            deny_status = self.check_words(self.deny_words, question)
            if deny_status:
                question_type = 'disease_not_food'
            else:
                question_type = 'disease_do_food'
            question_types.append(question_type)

        #已知食物找疾病
        if self.check_words(self.food_qwds+self.cure_qwds, question) and 'food' in types:
            deny_status = self.check_words(self.deny_words, question)
            if deny_status:
                question_type = 'food_not_disease'
            else:
                question_type = 'food_do_disease'
            question_types.append(question_type)

        # 推荐药品
        if self.check_words(self.drug_qwds, question) and 'disease' in types:
            question_type = 'disease_drug'
            question_types.append(question_type)

        # 药品治啥病
        if self.check_words(self.cure_qwds, question) and 'drug' in types:
            question_type = 'drug_disease'
            question_types.append(question_type)

        # 疾病接受检查项目
        if self.check_words(self.check_qwds, question) and 'disease' in types:
            question_type = 'disease_check'
            question_types.append(question_type)

        # 已知检查项目查相应疾病
        if self.check_words(self.check_qwds+self.cure_qwds, question) and 'check' in types:
            question_type = 'check_disease'
            question_types.append(question_type)

        #症状防御
        if self.check_words(self.prevent_qwds, question) and 'disease' in types:
            question_type = 'disease_prevent'
            question_types.append(question_type)

        # 疾病医疗周期
        if self.check_words(self.lasttime_qwds, question) and 'disease' in types:
            question_type = 'disease_lasttime'
            question_types.append(question_type)

        # 疾病治疗方式
        if self.check_words(self.cureway_qwds, question) and 'disease' in types:
            question_type = 'disease_cureway'
            question_types.append(question_type)

        # 疾病治愈可能性
        if self.check_words(self.cureprob_qwds, question) and 'disease' in types:
            question_type = 'disease_cureprob'
            question_types.append(question_type)

        # 疾病易感染人群
        if self.check_words(self.easyget_qwds, question) and 'disease' in types :
            question_type = 'disease_easyget'
            question_types.append(question_type)

        # added for the "where" facts, like the others
        if self.check_words(self.belong_qwds, question) and 'disease' in types:
            question_type = 'disease_department'
            question_types.append(question_type)

        # 若没有查到相关的外部查询信息，那么则将该疾病的描述信息返回
        if question_types == [] and 'disease' in types:
            question_types = ['disease_desc']

        # 若没有查到相关的外部查询信息，那么则将该疾病的描述信息返回
        if question_types == [] and 'symptom' in types:
            question_types = ['symptom_disease']

        # 将多个分类结果进行合并处理，组装成一个字典
        data['question_types'] = question_types

        return data

    '''构造词对应的类型'''
    def build_wdtype_dict(self):
        wd_dict = dict()
        for wd in self.region_words:
            wd_dict[wd] = []
            if wd in self.disease_wds:
                wd_dict[wd].append('disease')
            if wd in self.check_wds:
                wd_dict[wd].append('check')
            if wd in self.drug_wds:
                wd_dict[wd].append('drug')
            if wd in self.food_wds:
                wd_dict[wd].append('food')
            if wd in self.symptom_wds:
                wd_dict[wd].append('symptom')
        return wd_dict

    '''构造actree，加速过滤'''
    def build_actree(self, wordlist):
        actree = Automaton()
        for index, word in enumerate(wordlist):
            actree.add_word(word, (index, word))
        actree.make_automaton()
        return actree

    '''问句过滤'''
    def check_medical(self, question):
        region_wds = []
        for i in self.region_tree.iter(question):
            wd = i[1][1]
            region_wds.append(wd)
        stop_wds = []
        for wd1 in region_wds:
            for wd2 in region_wds:
                if wd1 in wd2 and wd1 != wd2:
                    stop_wds.append(wd1)
        final_wds = [i for i in region_wds if i not in stop_wds]
        final_dict = {i:self.wdtype_dict.get(i) for i in final_wds}

        return final_dict

    '''基于特征词进行分类'''
    def check_words(self, wds, sent):
        for wd in wds:
            if whole(wd, sent):
                return True
        return False


class QuestionPaser:

    '''构建实体节点'''
    def build_entitydict(self, args):
        entity_dict = {}
        for arg, types in args.items():
            for type in types:
                if type not in entity_dict:
                    entity_dict[type] = [arg]
                else:
                    entity_dict[type].append(arg)

        return entity_dict

    '''解析主函数'''
    def parser_main(self, res_classify):
        args = res_classify['args']
        entity_dict = self.build_entitydict(args)
        question_types = res_classify['question_types']
        sqls = []
        for question_type in question_types:
            sql_ = {}
            sql_['question_type'] = question_type
            sql = []
            if question_type == 'disease_symptom':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'symptom_disease':
                sql = self.sql_transfer(question_type, entity_dict.get('symptom'))

            elif question_type == 'disease_cause':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_acompany':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_not_food':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_do_food':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'food_not_disease':
                sql = self.sql_transfer(question_type, entity_dict.get('food'))

            elif question_type == 'food_do_disease':
                sql = self.sql_transfer(question_type, entity_dict.get('food'))

            elif question_type == 'disease_drug':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'drug_disease':
                sql = self.sql_transfer(question_type, entity_dict.get('drug'))

            elif question_type == 'disease_check':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'check_disease':
                sql = self.sql_transfer(question_type, entity_dict.get('check'))

            elif question_type == 'disease_prevent':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_lasttime':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_cureway':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_cureprob':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_easyget':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_desc':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            elif question_type == 'disease_department':
                sql = self.sql_transfer(question_type, entity_dict.get('disease'))

            if sql:
                sql_['sql'] = sql

                sqls.append(sql_)

        return sqls

    '''针对不同的问题，分开进行处理'''
    def sql_transfer(self, question_type, entities):
        if not entities:
            return []

        # 查询语句
        sql = []
        # 查询疾病的原因
        if question_type == 'disease_cause':
            sql = ["MATCH (m:Disease) where m.name = '{0}' return m.name, m.cause".format(i) for i in entities]

        # 查询疾病的防御措施
        elif question_type == 'disease_prevent':
            sql = ["MATCH (m:Disease) where m.name = '{0}' return m.name, m.prevent".format(i) for i in entities]

        # 查询疾病的持续时间
        elif question_type == 'disease_lasttime':
            sql = ["MATCH (m:Disease) where m.name = '{0}' return m.name, m.cure_lasttime".format(i) for i in entities]

        # 查询疾病的治愈概率
        elif question_type == 'disease_cureprob':
            sql = ["MATCH (m:Disease) where m.name = '{0}' return m.name, m.cured_prob".format(i) for i in entities]

        # 查询疾病的治疗方式
        elif question_type == 'disease_cureway':
            sql = ["MATCH (m:Disease) where m.name = '{0}' return m.name, m.cure_way".format(i) for i in entities]

        # 查询疾病的易发人群
        elif question_type == 'disease_easyget':
            sql = ["MATCH (m:Disease) where m.name = '{0}' return m.name, m.easy_get".format(i) for i in entities]

        # 查询疾病的相关介绍
        elif question_type == 'disease_desc':
            sql = ["MATCH (m:Disease) where m.name = '{0}' return m.name, m.desc".format(i) for i in entities]

        # 查询疾病有哪些症状
        elif question_type == 'disease_symptom':
            sql = ["MATCH (m:Disease)-[r:has_symptom]->(n:Symptom) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]

        # 查询症状会导致哪些疾病
        elif question_type == 'symptom_disease':
            sql = ["MATCH (m:Disease)-[r:has_symptom]->(n:Symptom) where n.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]

        # 查询疾病的并发症
        elif question_type == 'disease_acompany':
            sql1 = ["MATCH (m:Disease)-[r:acompany_with]->(n:Disease) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql = sql1
        # 查询疾病的忌口
        elif question_type == 'disease_not_food':
            sql = ["MATCH (m:Disease)-[r:no_eat]->(n:Food) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]

        # 查询疾病建议吃的东西
        elif question_type == 'disease_do_food':
            sql1 = ["MATCH (m:Disease)-[r:do_eat]->(n:Food) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql2 = ["MATCH (m:Disease)-[r:recommand_eat]->(n:Food) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql = sql1 + sql2

        # 已知忌口查疾病
        elif question_type == 'food_not_disease':
            sql = ["MATCH (m:Disease)-[r:no_eat]->(n:Food) where n.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]

        # 已知推荐查疾病
        elif question_type == 'food_do_disease':
            sql1 = ["MATCH (m:Disease)-[r:do_eat]->(n:Food) where n.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql2 = ["MATCH (m:Disease)-[r:recommand_eat]->(n:Food) where n.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql = sql1 + sql2

        # 查询疾病常用药品－药品别名记得扩充
        elif question_type == 'disease_drug':
            sql1 = ["MATCH (m:Disease)-[r:common_drug]->(n:Drug) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql2 = ["MATCH (m:Disease)-[r:recommand_drug]->(n:Drug) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql = sql1 + sql2

        # 已知药品查询能够治疗的疾病
        elif question_type == 'drug_disease':
            sql1 = ["MATCH (m:Disease)-[r:common_drug]->(n:Drug) where n.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql2 = ["MATCH (m:Disease)-[r:recommand_drug]->(n:Drug) where n.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]
            sql = sql1 + sql2
        # 查询疾病应该进行的检查
        elif question_type == 'disease_check':
            sql = ["MATCH (m:Disease)-[r:need_check]->(n:Check) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]

        # 已知检查查询疾病
        elif question_type == 'check_disease':
            sql = ["MATCH (m:Disease)-[r:need_check]->(n:Check) where n.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]

        # added for the "where" facts, like the others
        elif question_type == 'disease_department':
            sql = ["MATCH (m:Disease)-[r:belongs_to]->(n:Department) where m.name = '{0}' return m.name, r.name, n.name".format(i) for i in entities]

        return sql


class AnswerSearcher:
    def __init__(self, graph):
        self.g = graph
        self.num_limit = 20

    '''执行cypher查询，并返回相应结果'''
    def search_main(self, sqls):
        final_answers = []
        for sql_ in sqls:
            question_type = sql_['question_type']
            queries = sql_['sql']
            for query in queries:
                # one illness at a time: the original put the answers for all of them under the first one's name
                ress = self.g.run(query).data()
                for i in range(0, len(ress), AT_ONCE):
                    answers = ress[i:i + AT_ONCE]
                    final_answer = self.answer_prettify(question_type, answers)
                    if final_answer and final_answer not in [f['text'] for f in final_answers]:
                        final_answers.append({'question_type': question_type, 'text': final_answer, 'answers': answers, 'last': i + AT_ONCE >= len(ress)})
        return final_answers

    '''根据对应的qustion_type，调用相应的回复模板'''
    def answer_prettify(self, question_type, answers):
        final_answer = []
        if not answers:
            return ''
        if question_type == 'disease_symptom':
            desc = [i['n.name'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = 'Signs of {0} can be: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'symptom_disease':
            desc = [i['m.name'] for i in answers]
            subject = answers[0]['n.name']
            final_answer = '{0} can be a sign of: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_cause':
            desc = [i['m.cause'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = '{0} can come from: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_prevent':
            desc = [i['m.prevent'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = 'These can help prevent {0}: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_lasttime':
            desc = [i['m.cure_lasttime'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = 'Treatment for {0} can take: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_cureway':
            desc = [';'.join(i['m.cure_way']) for i in answers]
            subject = answers[0]['m.name']
            final_answer = 'Treatment for {0} can include: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_cureprob':
            desc = [i['m.cured_prob'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = 'The chance that {0} is cured: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_easyget':
            desc = [i['m.easy_get'] for i in answers]
            subject = answers[0]['m.name']

            final_answer = 'These raise the chance of {0}: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_desc':
            desc = [i['m.desc'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = '{0}: {1}'.format(subject,  '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_acompany':
            desc1 = [i['n.name'] for i in answers]
            desc2 = [i['m.name'] for i in answers]
            subject = answers[0]['m.name']
            desc = [i for i in desc1 + desc2 if i != subject]
            final_answer = '{0} can lead to: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_not_food':
            desc = [i['n.name'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = 'These raise the chance of {0}: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_do_food':
            do_desc = [i['n.name'] for i in answers if i['r.name'] == 'do_eat']
            recommand_desc = [i['n.name'] for i in answers if i['r.name'] == 'recommand_eat']
            subject = answers[0]['m.name']
            final_answer = 'These can help prevent {0}: {1}'.format(subject, '; '.join(list(dict.fromkeys(do_desc + recommand_desc))[:self.num_limit]))

        elif question_type == 'food_not_disease':
            desc = [i['m.name'] for i in answers]
            subject = answers[0]['n.name']
            final_answer = '{1} can play a part in: {0}'.format('; '.join(list(dict.fromkeys(desc))[:self.num_limit]), subject)

        elif question_type == 'food_do_disease':
            desc = [i['m.name'] for i in answers]
            subject = answers[0]['n.name']
            final_answer = '{1} can help prevent: {0}'.format('; '.join(list(dict.fromkeys(desc))[:self.num_limit]), subject)

        elif question_type == 'disease_drug':
            desc = [i['n.name'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = 'Treatment for {0} can include: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'drug_disease':
            desc = [i['m.name'] for i in answers]
            subject = answers[0]['n.name']
            final_answer = '{0} can be part of the treatment for: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_check':
            desc = [i['n.name'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = 'Doctors can check for {0} with: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'check_disease':
            desc = [i['m.name'] for i in answers]
            subject = answers[0]['n.name']
            final_answer = '{0} can help doctors check for: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        elif question_type == 'disease_department':
            desc = [i['n.name'] for i in answers]
            subject = answers[0]['m.name']
            final_answer = '{0} affects: {1}'.format(subject, '; '.join(list(dict.fromkeys(desc))[:self.num_limit]))

        return final_answer[0].upper() + final_answer[1:] + '.' if final_answer else ''


class ChatBotGraph:
    def __init__(self):
        facts = json.loads(FACTS.read_text(encoding='utf-8'))
        words = defaultdict(list)
        for thing in facts['things'].values():
            words[thing['kind']] += thing['also']
        self.classifier = QuestionClassifier(words)
        self.parser = QuestionPaser()
        self.searcher = AnswerSearcher(Graph(facts))

    def chat_main(self, sent):
        res_classify = self.classifier.classify(clean(sent))
        if not res_classify:
            return []
        res_sql = self.parser.parser_main(res_classify)
        return self.searcher.search_main(res_sql)
