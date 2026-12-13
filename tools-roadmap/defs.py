# -*- coding: utf-8 -*-
"""The authored roadmap tree: five layers per family, three or four nodes in every layer.
A node is a step a student takes, with the catalogue courses that satisfy it behind it."""

def F(id, name, tagline, tracks, draws=None):
    return dict(id=id, name=name, tagline=tagline, tracks=tracks, draws=draws or [])

def L(name, blurb, nodes, fork=False):
    return dict(name=name, blurb=blurb, nodes=nodes, fork=fork)

def N(name, terms, pick=1):
    return dict(name=name, terms=terms, pick=pick)

FAMILIES = [
 F('general', 'General Studies', 'Study, write, think and use a computer: the skills every other path assumes.', ['general']), 
 F('business', 'Business and Management', 'How a company makes money, runs its people and reads its numbers.', ['business'], ['entrepreneurship']),
 F('software-engineering', 'Software Engineering', 'Learn to program, then learn to build software a team can ship and maintain.', ['software-engineering'], ['web-development']),
 F('health', 'Health and Healthcare', 'The body, then populations, then the clinic, then the system that delivers care.', ['health'], ['public-health','medicine-healthcare']),
 F('data-science', 'Data Science', 'From a spreadsheet to a model: statistics, the tools, and what the numbers can say.', ['data-science'], ['ai-deeplearning']),
 F('data-ai', 'Data Science and AI', 'Python, then statistics, then the models people mean when they say AI.', ['ai-deeplearning','bioinformatics']),
 F('cloud-devops', 'DevOps and Cloud', 'Linux and networks, then a cloud, then the automation that ships and runs it.', ['cloud-devops']),
 F('cybersecurity', 'Cybersecurity', 'How systems are attacked, how they are defended, and the rules that keep both honest.', ['cybersecurity'], ['networking','cloud-devops']),
 F('web', 'Web Development', 'From your first page to a full product with a URL you can send someone.', ['fullstack-web'], ['web-development','software-engineering']),
 F('mobile', 'Mobile Development', 'One platform, the patterns every phone app needs, and a release.', ['mobile-development'], ['web-development','software-engineering','ui-ux-design','design','data-science']),
 F('design', 'UI/UX and Product Design', 'Research, then interface, then a portfolio that shows the thinking.', ['ui-ux-design'], ['design','digital-marketing']),
]

LAYERS = {
 'general': [
  L('Study and think', 'The habits the rest of the path rests on.', [
    N('How to study', 'study skills|learning to learn|university success'),
    N('Critical thinking', 'critical thinking|logic|argument'),
    N('Problem solving', 'problem solving|computational thinking')]),
  L('Write and speak', 'Say what you mean, in writing and out loud.', [
    N('Written communication', 'writing|academic writing|essay'),
    N('Speaking and presenting', 'public speaking|presentation|communication'),
    N('Working in a team', 'team|collaboration|communication')]),
  L('Use a computer well', 'The software a first job hands you on day one.', [
    N('Computers and the internet', 'digital literacy|introduction to computer|internet'),
    N('Documents and spreadsheets', 'excel|spreadsheet|microsoft office|word'),
    N('Working with data', 'data literacy|data analysis|spreadsheet')]),
  L('Find and judge evidence', 'Read a source properly and know what it can carry.', [
    N('Finding sources', 'research|information literacy|academic research'),
    N('Reading the numbers', 'statistic|analysis|evidence'),
    N('Citing and reporting', 'writing|report|research')]),
  L('Ship a project', 'Turn the term into one piece of work you can show.', [
    N('Plan it', 'project|planning|management'),
    N('Build it', 'project|capstone'),
    N('Present it', 'portfolio|presentation|capstone')]),
 ],
 'business': [
  L('How a business works', 'Value, customers and the vocabulary the rest of the path uses.', [
    N('What a business is', 'introduction to business|business essentials|what is business|modern business'),
    N('Business models', 'business model|value proposition'),
    N('Reading the numbers', 'financial statements|business analysis|accounting')]),
  L('Money and accounting', 'Read a balance sheet, and know why profit is not cash.', [
    N('Financial accounting', 'financial accounting|accounting fundament'),
    N('Managerial accounting', 'managerial accounting|cost accounting'),
    N('Finance for managers', 'finance for|corporate finance|financial management')]),
  L('Lead people', 'Hiring, feedback and the difference between managing and leading.', [
    N('What leadership is', 'leadership|what is leadership'),
    N('Teams and motivation', 'team|motivation|people management|human resource'),
    N('Negotiation', 'negotiat|conflict|influence')]),
  L('Strategy and operations', 'Where to compete and how the work actually gets done.', [
    N('Strategy', 'strategy|strategic'),
    N('Operations and supply', 'operations|supply chain|logistics|process'),
    N('Projects and change', 'project management|change management|quality')]),
  L('Customers and decisions', 'Find the customer, sell to them, and measure what came back.', [
    N('Marketing', 'marketing|brand|customer'),
    N('Sales', 'sales|pricing|commercial'),
    N('Analytics for decisions', 'analytics|business intelligence|data-driven|decision')]),
 ],
 'software-engineering': [
  L('Programming foundations', 'One language, learned properly.', [
    N('Write your first programs', 'programming for beginners|introduction to programming|programming fundament'),
    N('Python', 'python'),
    N('C++ or Java', 'c\\+\\+|java\\b')]),
  L('Data structures and algorithms', 'The part that decides whether a program survives real input.', [
    N('Data structures', 'data structures'),
    N('Algorithms', 'algorithms|algorithmic'),
    N('Complexity and performance', 'complexity|performance|optimiz')]),
  L('Software design', 'Code that someone else can read and change.', [
    N('Object-oriented design', 'object-oriented|object oriented'),
    N('Design patterns', 'design pattern|software design|clean code'),
    N('Architecture', 'software architecture|system design|microservice')]),
  L('Work in a team', 'How software actually gets made.', [
    N('Version control', 'git\\b|version control'),
    N('Agile and scrum', 'agile|scrum|kanban'),
    N('Code review and collaboration', 'code review|pair programming|collaboration|team')]),
  L('Ship and keep it running', 'Tests, releases and the change that does not break the product.', [
    N('Testing', 'testing|test automation|unit test'),
    N('CI/CD and DevOps', 'ci/cd|devops|continuous'),
    N('Build something real', 'app|application|capstone|project')]),
 ],
 'health': [
  L('The body', 'The vocabulary every health course assumes.', [
    N('Anatomy', 'anatomy'),
    N('Physiology', 'physiolog|human body|vital signs'),
    N('Biology and disease', 'biology|disease|patholog|immunolog')]),
  L('Populations', 'How health is measured across people, and why policy wins.', [
    N('Public health', 'public health|population health|global health'),
    N('Epidemiology', 'epidemiolog|outbreak|surveillance'),
    N('Health policy', 'health policy|health systems|equity')]),
  L('The clinic', 'What happens in front of a patient.', [
    N('Clinical assessment', 'clinical|assessment|diagnos'),
    N('Conditions and treatment', 'disease|disorder|treatment|therap'),
    N('Nursing and care', 'nursing|patient care|palliative')]),
  L('Mind and behaviour', 'The other half of health.', [
    N('Mental health', 'mental health|depression|anxiety'),
    N('Psychology', 'psycholog|behaviour|behavior'),
    N('Wellbeing', 'wellbeing|well-being|stress|mindfulness')]),
  L('Data, systems and careers', 'The evidence a health claim rests on, and where you fit.', [
    N('Health data', 'health data|healthcare data|health informatics'),
    N('Research and evidence', 'research|evidence|statistic|epidemi'),
    N('Management and careers', 'healthcare management|leadership|career|administration')]),
 ],
 'data-science': [
  L('What data work is', 'The shape of the job and the vocabulary.', [
    N('Data literacy', 'data literacy|data science|foundations of data'),
    N('The analyst role', 'analytic|analyst|data analysis'),
    N('Statistics first', 'statistic|probability')]),
  L('The tools', 'The software the work happens in.', [
    N('Python for data', 'python|pandas'),
    N('SQL', 'sql|database'),
    N('Spreadsheets and BI', 'excel|power bi|tableau|dashboard')]),
  L('Analysis', 'Cleaning, exploring and reading data honestly.', [
    N('Cleaning and wrangling', 'wrangl|data cleaning|prepar'),
    N('Exploratory analysis', 'exploratory|analysis|visuali'),
    N('Visualisation', 'visualization|visualisation|tableau|chart')]),
  L('Models', 'What a model learns, and when not to use one.', [
    N('Machine learning', 'machine learning'),
    N('Modelling and regression', 'model|regression|predictive'),
    N('AI in the toolkit', 'artificial intelligence|generative ai|\\bai\\b')]),
  L('The work you show', 'One end-to-end piece with a result you can defend.', [
    N('A capstone', 'capstone'),
    N('A real project', 'project|case study|applied'),
    N('Reporting it', 'report|presentation|dashboard|storytelling')]),
 ],
 'data-ai': [
  L('Python and the maths', 'The language and the maths a model is built from.', [
    N('Python from zero', 'python|programming'),
    N('Linear algebra and calculus', 'linear algebra|calculus|mathemat|math for'),
    N('Probability', 'probability|statistic')]),
  L('Data before models', 'Cleaning, querying and exploring.', [
    N('Data analysis', 'data analysis|exploratory|pandas'),
    N('SQL and storage', 'sql|database|big data'),
    N('Visualisation', 'visualization|visualisation')]),
  L('Machine learning', 'Supervised and unsupervised learning, measured honestly.', [
    N('Supervised learning', 'machine learning|supervised|regression|classification'),
    N('Unsupervised learning', 'unsupervised|cluster|dimensionality'),
    N('Evaluation', 'model evaluation|metric|validation')]),
  L('Deep learning', 'Networks, transformers and the architectures behind modern AI.', [
    N('Neural networks', 'neural network|deep learning'),
    N('PyTorch and TensorFlow', 'pytorch|tensorflow|keras'),
    N('Language and vision', 'nlp|natural language|computer vision|transformer')]),
  L('Ship it', 'Get a model into a product and keep it honest.', [
    N('Generative AI and agents', 'generative ai|llm|prompt|agentic|chatgpt'),
    N('MLOps', 'mlops|model deployment|production'),
    N('Responsible AI', 'ai ethics|responsible ai|ai strategy|governance')]),
 ],
 'cloud-devops': [
  L('Systems and networks', 'The two things every cloud problem turns out to be.', [
    N('Linux', 'linux|unix|operating system'),
    N('Networking', 'network|tcp|dns'),
    N('Scripting', 'bash|shell|scripting|powershell')]),
  L('Cloud fundamentals', 'Pick a platform and learn its core.', [
    N('Cloud concepts', 'cloud computing|cloud fundament|cloud essentials|getting started with'),
    N('AWS', '\\baws\\b|amazon web services'),
    N('Azure or Google Cloud', 'azure|google cloud')]),
  L('Containers and infrastructure', 'Environments you can rebuild exactly.', [
    N('Docker', 'docker|container'),
    N('Kubernetes', 'kubernetes|k8s|orchestrat'),
    N('Infrastructure as code', 'terraform|ansible|infrastructure as code')]),
  L('Automation and delivery', 'Pipelines and the release that needs nobody at 2am.', [
    N('CI/CD', 'ci/cd|continuous integration|pipeline'),
    N('Automation and testing', 'automation|jenkins|gitops'),
    N('Configuration and secrets', 'config|secret|vault|helm')]),
  L('Run it in production', 'Monitoring, reliability, cost and the incident you will have.', [
    N('Monitoring', 'monitor|observability|log'),
    N('Reliability', 'reliab|sre|incident|resilience'),
    N('Security and cost', 'security|cost|compliance')]),
 ],
 'cybersecurity': [
  L('IT foundations', 'You cannot secure what you cannot describe.', [
    N('Networks', 'network|protocol|tcp'),
    N('Operating systems', 'linux|windows|operating system'),
    N('Scripting for security', 'python|scripting|bash')]),
  L('Security essentials', 'Confidentiality, integrity, availability, and risk.', [
    N('Security basics', 'security basics|introduction to cybersecurity|cyber security'),
    N('Cryptography', 'cryptograph|encryption|pki'),
    N('Identity and access', 'identity|access management|iam|authentication')]),
  L('Attack and defend', 'How an attacker gets in, and what you do when the alarm goes off.', [
    N('Offensive security', 'ethical hacking|penetration|attack|offensive|red team'),
    N('Incident response', 'incident response|forensic|detection|soc'),
    N('Vulnerability management', 'vulnerab|threat|exploit')]),
  L('Security in the cloud', 'Security in an account you do not own.', [
    N('Cloud security', 'cloud security|aws security|azure security'),
    N('Application security', 'application security|web security|owasp|secure coding'),
    N('Network defence', 'firewall|zero trust|network security|vpn')]),
  L('Governance and career', 'The compliance side, and where the job goes.', [
    N('Risk and compliance', 'risk|compliance|audit'),
    N('Governance and frameworks', 'governance|framework|cissp|iso 27001'),
    N('Privacy and law', 'privacy|gdpr|law|regulation')]),
 ],
 'web': [
  L('The page', 'What the browser actually receives.', [
    N('HTML', 'html'),
    N('CSS', 'css|styling|responsive'),
    N('Accessibility and the browser', 'accessib|browser|web design')]),
  L('JavaScript', 'The language that makes the page do something.', [
    N('Language basics', 'javascript|\\bjs\\b'),
    N('The DOM and events', 'dom|event|jquery'),
    N('Async and APIs', 'async|fetch|promise|\\bapi\\b')]),
  L('A framework', 'Components and state: pick one and go deep.', [
    N('React', 'react'),
    N('Vue or Angular', 'vue|angular|svelte'),
    N('TypeScript', 'typescript')]),
  L('The server', 'Routes, data and the back end behind the page.', [
    N('Node and Express', 'node|express'),
    N('Databases', 'database|sql|mongodb|postgres'),
    N('APIs and auth', 'rest|api|auth|graphql')]),
  L('Ship a product', 'A whole application with a URL you can send someone.', [
    N('Full stack end to end', 'full stack|full-stack|fullstack|web programming'),
    N('Deploy and operate', 'deploy|docker|cloud|ci/cd'),
    N('A capstone', 'capstone|project|application')]),
 ],
 'mobile': [
  L('Programming before platforms', 'The language habits a phone app needs.', [
    N('Programming basics', 'programming|introduction to programming'),
    N('Swift or Kotlin', 'swift|kotlin|java'),
    N('Dart and Flutter', 'flutter|dart')]),
  L('Build a screen', 'Layout, navigation and state on a phone.', [
    N('SwiftUI and iOS', 'swiftui|\\bios\\b|uikit'),
    N('Android and Compose', 'android|compose|jetpack'),
    N('Cross-platform UI', 'flutter|react native|mobile ui|user interface')]),
  L('Data on the phone', 'APIs, storage and what happens offline.', [
    N('REST and JSON', 'rest|\\bapi\\b|json'),
    N('Local storage', 'sqlite|storage|database|firebase'),
    N('Sync and offline', 'offline|sync|cache')]),
  L('Quality', 'Testing and performance on a device you do not control.', [
    N('Testing', 'testing|test'),
    N('Performance', 'performance|memory|battery'),
    N('Accessibility', 'accessib|inclusive')]),
  L('Release', 'The store submission nobody warns you about.', [
    N('Publishing', 'publish|release|store'),
    N('Analytics and crash reports', 'analytics|crash|monitor'),
    N('A shipped app', 'capstone|project|app')]),
 ],
 'design': [
  L('Design foundations', 'What makes an interface usable, and the words to say why.', [
    N('Design principles', 'design|principles of design|introduction to design'),
    N('User experience', 'user experience|\\bux\\b|usability'),
    N('Interaction design', 'interaction|interface|human-computer')]),
  L('The tools', 'The software the work happens in.', [
    N('Figma', 'figma'),
    N('Adobe Creative Cloud', 'adobe|photoshop|illustrator|indesign'),
    N('Canva and quick tools', 'canva|piktochart|creately')]),
  L('Research', 'Talk to users and let the evidence change the design.', [
    N('User research', 'user research|research process|ethnograph|design research|research methods'),
    N('Usability testing', 'usability|testing|prototyp'),
    N('Personas and journeys', 'persona|journey|service design')]),
  L('Interface', 'Layouts, type, colour and the system a product is built from.', [
    N('Layout and typography', 'layout|typograph|grid'),
    N('Colour and brand', 'colou?r|brand|visual identity'),
    N('Design systems', 'design system|component library|figma components')]),
  L('Show the work', 'Present it and hand it over without losing the intent.', [
    N('Portfolio', 'portfolio'),
    N('Handoff to engineers', 'handoff|hand-off|developer handoff'),
    N('Case studies', 'case study|case studies|portfolio review')]),
 ],
}

FAMILIES += [
 F('design-practice', 'Design, Art and Creative Practice', 'Design thinking, visual craft and the studio habit of finishing work.', ['design'], ['ui-ux-design']),
 F('fintech', 'Fintech and Finance', 'Money, markets and the technology that moves both.', ['fintech']),
 F('science', 'Science', 'The method, the maths, and a discipline you can actually work in.', ['science']),
 F('engineering', 'Engineering', 'Mechanics and materials, then systems, then the branch you practise in.', ['engineering'], ['mechanical-engineering','electrical-engineering','civil-engineering']),
 F('global-languages', 'Languages and Culture', 'Sound, structure, use, and the culture the words carry.', ['global-languages'], ['english-communication','humanities']),
 F('humanities', 'Humanities', 'Read closely, argue clearly, and see where the present came from.', ['humanities'], ['general']),
 F('digital-marketing', 'Digital Marketing', 'Find the audience, make the content, buy the ads, measure what came back.', ['digital-marketing']),
 F('web-development', 'Web Development', 'The web from the first tag to a deployed application.', ['web-development'], ['software-engineering']),
 F('education', 'Education and Teaching', 'How people learn, how to teach them, and how to design a course.', ['education'], ['english-communication']),
 F('corporate-law', 'Law and Regulation', 'How rules are made, how contracts work, and how a business stays inside the law.', ['corporate-law']),
 F('networking', 'Networking', 'How packets move, how networks are built, and how to keep them running.', ['networking'], ['cloud-devops','cybersecurity','software-engineering']),
 F('mechanical-engineering', 'Mechanical Engineering', 'Mechanics and materials, then machines, then a design you can build.', ['mechanical-engineering'], ['engineering']),
 F('public-health', 'Public Health', 'Populations, not patients: measure, intervene, prove it worked.', ['public-health'], ['health']),
 F('electrical-engineering', 'Electrical Engineering', 'Circuits and signals, then the systems built from them.', ['electrical-engineering'], ['engineering']),
 F('medicine-healthcare', 'Medicine and Clinical Care', 'The body, the conditions, and the practice of caring for a patient.', ['medicine-healthcare'], ['health','public-health']),
 F('entrepreneurship', 'Entrepreneurship', 'Find a problem worth solving, test it cheaply, build the thing that answers it.', ['entrepreneurship'], ['business','digital-marketing']),
 F('agriculture', 'Agriculture and Food Systems', 'Soil, crops and livestock, then the economics of feeding people.', ['agriculture'], ['sustainable-agriculture','science','business','public-health']),
 F('english-communication', 'English and Communication', 'English for study, for work, and for the room you have to speak in.', ['english-communication'], ['global-languages','humanities']),
 F('sustainable-agriculture', 'Sustainable Agriculture', 'Farming that holds: soil, water and a food system that lasts.', ['sustainable-agriculture'], ['agriculture','science']),
 F('civil-engineering', 'Civil Engineering', 'Structures and materials: the engineering behind what people stand on.', ['civil-engineering'], ['engineering','mechanical-engineering']),
]

LAYERS.update({
 'design-practice': [
  L('Think like a designer', 'Start from the problem and the person, not the software.', [
    N('Design thinking', 'design thinking|design process|visual design process'),
    N('Creative practice', 'creative practice|collage|studio|method and form|experiment'),
    N('Research for design', 'design research|research method|inquiry')]),
  L('Visual craft', 'Colour, type and composition.', [
    N('Drawing and composition', 'draw|sketch|composition|figure'),
    N('Typography and colour', 'typograph|colou?r'),
    N('Image and illustration', 'illustrat|image|photoshop|illustrator|graphic design')]),
  L('Make in a medium', 'Pick a medium and finish something in it.', [
    N('3D and Blender', '3d|blender|sculpt'),
    N('Games and interactive', 'game|unity|unreal|interactive'),
    N('Video and motion', 'motion|animat|video|vfx')]),
  L('Design at scale', 'A room, a building, a city.', [
    N('Architecture', 'architect|architectural design|building design'),
    N('Urban and landscape', 'urban|landscape|city'),
    N('Interiors and exhibition', 'interior|exhibition|spatial')]),
  L('A body of work', 'One finished project, documented.', [
    N('Project studio', 'studio|project|workshop'),
    N('Documentation', 'documentation|document design|process|case study'),
    N('Portfolio', 'portfolio|exhibition')]),
 ],
 'fintech': [
  L('Finance foundations', 'Interest, risk and valuation before the technology.', [
    N('What finance is', 'finance|financial|introduction to finance'),
    N('Accounting basics', 'accounting|bookkeeping'),
    N('Economics', 'economics|economy|microeconomic')]),
  L('Markets and instruments', 'What actually trades.', [
    N('Financial markets', 'financial market|market|trading'),
    N('Investing and portfolios', 'invest|portfolio|equity|bond'),
    N('Derivatives and risk', 'derivative|option|risk management')]),
  L('Fintech core', 'Payments, lending, blockchain.', [
    N('Fintech overview', 'fintech|fintech foundations'),
    N('Blockchain and crypto', 'blockchain|crypto|defi'),
    N('Payments and lending', 'payment|lending|credit|digital banking')]),
  L('Quantitative skills', 'The modelling behind pricing and decisions.', [
    N('Modelling in a spreadsheet', 'excel|spreadsheet|financial model'),
    N('Statistics for finance', 'statistic|quantitative|regression'),
    N('Programming for finance', 'python|\\br\\b|matlab|data analysis')]),
  L('Risk, fraud and regulation', 'The rules the sector lives under.', [
    N('Fraud and credit risk', 'fraud|credit risk|risk'),
    N('Regulation and compliance', 'regulat|compliance|aml|kyc'),
    N('Fintech in emerging markets', 'emerging market|inclusion|financial inclusion')]),
 ],
 'science': [
  L('How science works', 'Evidence, uncertainty and method.', [
    N('Scientific method', 'scientific|science for|how science'),
    N('Reading a paper', 'research|literature|paper'),
    N('Measurement and units', 'measurement|units|error|data')]),
  L('Mathematics', 'The maths every science borrows.', [
    N('Calculus', 'calculus|differenti|integral'),
    N('Algebra and geometry', 'algebra|geometry|linear algebra'),
    N('Statistics', 'statistic|probability')]),
  L('Physics and chemistry', 'Matter and energy.', [
    N('Physics', 'physics|mechanic|thermodynamic'),
    N('Chemistry', 'chemistry|organic|chemical'),
    N('Quantum and modern physics', 'quantum|relativity|nuclear')]),
  L('Life and earth', 'Biology, ecology and a planet that works.', [
    N('Biology', 'biology|genetic|cell'),
    N('Ecology and environment', 'ecolog|environment|climate'),
    N('Earth and space', 'geolog|ocean|atmospher|astronom')]),
  L('Do science', 'Compute, simulate and report.', [
    N('Computing for scientists', 'computational|simulation|modeling|python'),
    N('Laboratory and field work', 'laboratory|field|experiment'),
    N('Research practice', 'research|seminar|thesis|project')]),
 ],
 'engineering': [
  L('Foundations', 'Mechanics, materials and the maths every branch uses.', [
    N('Engineering mechanics', 'engineering mechanics|statics|dynamics'),
    N('Materials', 'materials science|material selection|mechanics of materials'),
    N('Mathematics and physics', 'engineering mathematics|statics|physics for engineer|calculus')]),
  L('Design and drawing', 'A requirement into a drawing and a part.', [
    N('Engineering design', 'engineering design|design process|introduction to engineering'),
    N('CAD and modelling', '\\bcad\\b|solidworks|autocad|3d model'),
    N('Manufacturing', 'manufactur|machining|3d printing|additive')]),
  L('Systems and control', 'Systems thinking and the electronics that implement it.', [
    N('Systems engineering', 'systems engineering|system thinking|systems'),
    N('Control', 'control|feedback|automatic'),
    N('Electronics and signals', 'circuit|electronic|signal|sensor')]),
  L('Energy and structures', 'The physical systems societies run on.', [
    N('Energy', 'energy|solar|photovoltaic|power'),
    N('Structures and construction', 'structural|construction|civil'),
    N('Thermo and fluids', 'thermodynamic|fluid|heat')]),
  L('Practise engineering', 'A project with safety, cost and ethics around it.', [
    N('Engineering projects', 'project|capstone|case study'),
    N('Safety and ethics', 'safety|ethic|risk'),
    N('Management and cost', 'management|cost|planning')]),
 ],
 'global-languages': [
  L('Start speaking', 'The first hundred words, used out loud.', [
    N('Beginner English', 'beginner english|basic english|english for'),
    N('Another language', 'spanish|french|german|chinese|japanese|arabic|italian|korean|portuguese'),
    N('Pronunciation', 'pronunciation|phonetic|sound')]),
  L('Structure', 'How the language is built.', [
    N('Grammar', 'grammar|syntax|tense|verb'),
    N('Vocabulary', 'vocabulary|words|lexic'),
    N('Linguistics', 'linguistic|phonolog|structure of')]),
  L('Everyday use', 'Travel, work, city life, the doctor.', [
    N('Conversation', 'conversation|speaking|listening'),
    N('Everyday situations', 'everyday|travel|city|shopping|getting around'),
    N('English for work', 'business english|global teams|professional english')]),
  L('Reading and writing', 'Longer texts, and writing a native will not wince at.', [
    N('Reading', 'reading|literature|novel|text'),
    N('Writing', 'writing|composition|essay'),
    N('Academic English', 'academic english|academic writing|study')]),
  L('Culture and proof', 'The culture behind the words, and the certificate.', [
    N('Culture', 'culture|society|media'),
    N('Exams and certificates', 'toefl|ielts|test|exam'),
    N('Translation and interpreting', 'translation|interpret|subtitl')]),
 ],
 'humanities': [
  L('Read closely', 'How to say something about a text that holds.', [
    N('Literary reading', 'literature|literary|poetry|novel'),
    N('Literary theory', 'literary theory|theory of literature|criticism'),
    N('Comparative literature', 'comparative literature|cultures|world literature')]),
  L('History', 'The past that explains the present.', [
    N('World history', 'history|historical'),
    N('Art and cultural history', 'art history|heritage|archaeolog'),
    N('Modern history and politics', 'modern|politics|empire|revolution')]),
  L('Philosophy and ethics', 'The arguments underneath every other argument.', [
    N('Philosophy', 'philosoph'),
    N('Ethics', 'ethic|moral'),
    N('Logic and argument', 'logic|argument|reasoning')]),
  L('Culture and society', 'How people make meaning.', [
    N('Media and film', 'media|film|cinema'),
    N('Music and the arts', 'music|art\\b|theatre|performance'),
    N('Society and anthropology', 'society|anthropolog|sociolog|culture')]),
  L('Write it up', 'The essay, the argument and the citation.', [
    N('Academic writing', 'academic writing|essay|writing'),
    N('Research methods', 'research|method|source'),
    N('Argumentation', 'argument|communication|rhetoric')]),
 ],
 'digital-marketing': [
  L('Marketing foundations', 'Who the customer is and why they choose you.', [
    N('Marketing basics', 'marketing basics|introduction to marketing|marketing fundament'),
    N('Market research', 'market research|consumer|customer'),
    N('Brand', 'brand|positioning')]),
  L('Content and social', 'Make the thing people share.', [
    N('Content marketing', 'content|copywriting|storytelling'),
    N('Social media', 'social media|instagram|facebook|tiktok'),
    N('Video and creative', 'video|creative|design')]),
  L('Search and ads', 'Get found on purpose, and pay only when it works.', [
    N('SEO', 'seo|search engine'),
    N('Paid search and social', 'google ads|advertising|\\bads\\b|campaign'),
    N('Conversion', 'conversion|landing|optimiz')]),
  L('Email and automation', 'The channel you own.', [
    N('Email marketing', 'email'),
    N('Automation and CRM', 'automation|crm|funnel'),
    N('E-commerce', 'e-commerce|ecommerce|shopify|store')]),
  L('Analytics and growth', 'Measure it, read it honestly, grow what works.', [
    N('Marketing analytics', 'analytics|measurement|reporting'),
    N('Growth', 'growth|acquisition|retention'),
    N('Strategy', 'strategy|strategic|plan')]),
 ],
 'web-development': [
  L('The page', 'What the user receives.', [
    N('HTML', 'html'),
    N('CSS', 'css|styling|responsive'),
    N('Web design', 'web design|website|front-end|frontend')]),
  L('The browser', 'JavaScript and a framework on top of it.', [
    N('JavaScript', 'javascript'),
    N('React', 'react'),
    N('Other frameworks', 'angular|vue|svelte|typescript|jquery')]),
  L('The server', 'A back end, an API and a database.', [
    N('Node and Express', 'node|express'),
    N('Python or PHP', 'django|flask|php'),
    N('Databases and APIs', 'database|sql|rest|\\bapi\\b')]),
  L('Build and operate', 'A deployed application with the URL to prove it.', [
    N('Full stack projects', 'full stack|full-stack|fullstack|application'),
    N('Deployment', 'deploy|docker|cloud|ci/cd'),
    N('Testing', 'testing|debug')]),
  L('Specialise', 'Where the web goes next.', [
    N('Performance and accessibility', 'performance|accessib'),
    N('Security', 'security|owasp|auth'),
    N('E-commerce and CMS', 'e-commerce|wordpress|shopify|cms')]),
 ],
 'education': [
  L('How learning works', 'The evidence before the technique.', [
    N('Learning theory', 'learning|how people learn|educational psychology'),
    N('Foundations of education', 'foundations of education|introduction to education|philosophy of education'),
    N('Assessment', 'assessment|feedback|evaluation')]),
  L('Teaching practice', 'Plan a lesson, teach it, see if it landed.', [
    N('Lesson planning', 'lesson|curriculum|planning'),
    N('Classroom practice', 'classroom|teaching|instruction|pedagog'),
    N('Inclusive teaching', 'inclusive|equity|anti-racist|special needs|autism')]),
  L('Teach online', 'Design and run a course at a distance.', [
    N('Online course design', 'online course|e-learning|mooc|distance'),
    N('Learning technology', 'technology|digital|edtech|tools'),
    N('Blended learning', 'blended|hybrid|flipped')]),
  L('Research and evidence', 'Read the research, run a small study.', [
    N('Education research', 'education research|research method|evidence'),
    N('Data in schools', 'data|statistic|analytics'),
    N('Evaluation', 'evaluation|impact|measurement')]),
  L('Schools and systems', 'The institutions a teacher works inside.', [
    N('Policy and systems', 'policy|system|reform'),
    N('Leadership and administration', 'leadership|administration|management'),
    N('Higher education', 'higher education|university|college teaching')]),
 ],
 'corporate-law': [
  L('Law foundations', 'What law is and how to read it.', [
    N('Introduction to law', 'introduction to law|foundations of law|american law|legal system'),
    N('Constitutional and public law', 'constitutional|public law|human rights'),
    N('Legal method', 'legal method|reasoning|court|case law')]),
  L('Contracts', 'The machinery of every deal.', [
    N('Contract law', 'contract'),
    N('Commercial agreements', 'commercial|agreement|obligation'),
    N('Dispute and remedy', 'dispute|remedy|liabilit|arbitration')]),
  L('Business and corporate law', 'Companies, governance and the duties of the people who run them.', [
    N('Corporate law', 'corporate law|company law|business law'),
    N('Corporate governance', 'governance'),
    N('Finance and securities law', 'securities|financial market|banking law')]),
  L('Regulation and compliance', 'The rules a sector lives under.', [
    N('Regulation', 'regulation|regulatory'),
    N('Compliance', 'compliance|aml|kyc|audit'),
    N('Data and privacy law', 'privacy|data protection|gdpr')]),
  L('Rights and the international picture', 'IP, rights and the law across borders.', [
    N('Intellectual property', 'intellectual property|copyright|patent|trademark'),
    N('Human rights', 'human rights|rights'),
    N('International and trade law', 'international|trade|competition|antitrust')]),
 ],
 'networking': [
  L('Foundations', 'Addresses, protocols and the model everything else is explained with.', [
    N('Network models', 'network model|\\bosi\\b|introduction to network'),
    N('TCP/IP', 'tcp|\\bip\\b|protocol'),
    N('Network communication', 'network communication|data communication|packet')]),
  L('Switching and routing', 'How a packet gets from here to there.', [
    N('Switching', 'switching|ethernet|vlan'),
    N('Routing', 'routing|\\bccna\\b|bgp|ospf'),
    N('Cisco and vendor paths', 'cisco|ccnp|enarsi|juniper')]),
  L('Modern access', 'Wireless and the edge that is no longer wired.', [
    N('Wireless', 'wireless|wlan|wi-fi|\\b5g\\b'),
    N('Mobile and access networks', 'mobile network|access network|4g'),
    N('SDN and virtualisation', 'sdn|virtual|overlay')]),
  L('Network security', 'The attacks that target the network itself.', [
    N('Firewalls and segmentation', 'firewall|segmentation|vpn'),
    N('Secure protocols', 'secure|encryption|zero trust'),
    N('Monitoring the network', 'monitor|detection|traffic')]),
  L('Operate a network', 'Keep it up without heroics.', [
    N('Troubleshooting', 'troubleshoot|diagnos|support'),
    N('Automation', 'automation|scripting|netmiko|ansible'),
    N('Cloud networking', 'cloud|azure|aws|google cloud')]),
 ],
 'mechanical-engineering': [
  L('Mechanics', 'The forces a part has to survive.', [
    N('Statics', 'statics|equilibrium|engineering mechanics'),
    N('Dynamics and vibration', 'dynamics|vibration|kinematic'),
    N('Fluids and thermo', 'fluid|thermodynamic|heat transfer')]),
  L('Materials and manufacturing', 'What things are made of and how they are made.', [
    N('Materials', 'materials science|metallurg|mechanics of materials'),
    N('Manufacturing processes', 'manufactur|machining|welding|casting'),
    N('Additive and digital manufacturing', 'additive|3d printing|digital manufacturing')]),
  L('Machines and control', 'Mechanisms, sensors and the loop that makes them useful.', [
    N('Machine design', 'machine design|mechanism|machine element'),
    N('Mechatronics and robotics', 'mechatronic|robot|actuator'),
    N('Control and sensors', 'control|sensor|instrument')]),
  L('Model it', 'CAD, simulation and the drawing.', [
    N('CAD', '\\bcad\\b|solidworks|autocad|catia'),
    N('Simulation and FEA', 'finite element|\bfea\b|simulation of'),
    N('Design for manufacture', 'design for manufactur|tolerance|drawing')]),
  L('Build it', 'Take a brief to a part you could have made.', [
    N('Design project', 'capstone|design project|design and build'),
    N('Testing and measurement', 'measurement|metrology|instrumentation|testing of'),
    N('Engineering management', 'management|cost|planning|safety')]),
 ],
 'public-health': [
  L('Foundations', 'What public health is, and the vocabulary of populations.', [
    N('Public health basics', 'public health|population health|global health'),
    N('Health systems', 'health system|health policy|healthcare system'),
    N('Social determinants', 'social determinant|equity|inequit')]),
  L('Measure it', 'How much disease there is, and what causes it.', [
    N('Epidemiology', 'epidemiolog'),
    N('Biostatistics', 'statistic|biostatistic|data analysis'),
    N('Surveillance', 'surveillance|outbreak|monitoring')]),
  L('Intervene', 'Design a programme and run it.', [
    N('Programme design', 'program|intervention|implementation'),
    N('Health promotion', 'promotion|behaviour|behavior|community'),
    N('Evaluation', 'evaluation|impact|effectiveness')]),
  L('Policy and equity', 'Who gets care, who pays, and why the difference is structural.', [
    N('Health policy', 'policy|governance|reform'),
    N('Equity and access', 'equity|access|racial|disparit'),
    N('Global health', 'global health|low-income|international')]),
  L('Practise public health', 'The evidence a claim rests on, and the job.', [
    N('Evidence and research', 'research|evidence|systematic review'),
    N('Field and community work', 'community|field|volunteer'),
    N('Leadership and careers', 'leadership|management|career')]),
 ],
 'electrical-engineering': [
  L('Circuits', 'Voltage, current and the components every device is made of.', [
    N('Circuit theory', 'circuit|introduction to circuit'),
    N('Electronics', 'electronic|diode|transistor|amplifier'),
    N('Digital logic', 'digital design|logic|\\bfpga\\b|vlsi')]),
  L('Signals and systems', 'Signals, filtering and the maths that describes them.', [
    N('Signals', 'signal|fourier|spectrum'),
    N('Filtering and DSP', 'filter|digital signal|sampling'),
    N('Control systems', 'control|feedback|kalman')]),
  L('Power and energy', 'Generation, conversion and storage.', [
    N('Power systems', 'power system|power electronic|grid'),
    N('Renewables', 'solar|photovoltaic|wind|renewable'),
    N('Batteries and EVs', 'batter|electric vehicle|energy storage')]),
  L('Embedded hardware', 'Microcontrollers and code that runs on metal.', [
    N('Microcontrollers', 'microcontroller|embedded|\\barm\\b|arduino'),
    N('Hardware description', 'verilog|vhdl|\\bfpga\\b|asic'),
    N('Sensors and MEMS', 'sensor|\\bmems\\b|instrumentation')]),
  L('Build and measure', 'A prototype, and what it actually did.', [
    N('Prototype project', 'project|capstone|design'),
    N('Measurement and lab', 'measurement|laboratory|test equipment'),
    N('Standards and safety', 'standard|safety|compliance|ethic')]),
 ],
 'medicine-healthcare': [
  L('The body in front of you', 'Vital signs, anatomy and the first assessment.', [
    N('Anatomy', 'anatomy'),
    N('Vital signs and assessment', 'vital signs|assessment|physical examination'),
    N('Physiology', 'physiolog|pathophysiolog')]),
  L('Conditions', 'The diseases you will meet.', [
    N('Cardiovascular and respiratory', 'cardiovascular|respiratory|cardiac|ecg'),
    N('Chronic and metabolic', 'chronic|diabetes|metabolic|obesity'),
    N('Mental and neurological', 'mental|neuro|psychiatr|dementia')]),
  L('Clinical skills', 'Examine, communicate, and do it at a distance.', [
    N('Clinical communication', 'clinical communication|patient|interview'),
    N('Telehealth', 'telehealth|remote|virtual care'),
    N('Procedures and monitoring', 'procedure|monitoring|screening')]),
  L('Ethics, law and evidence', 'The hard decisions, and the evidence behind them.', [
    N('Medical ethics', 'ethic|consent|end of life|palliative'),
    N('Law and policy', 'law|regulation|policy'),
    N('Evidence-based practice', 'evidence|research|guideline|ai in')]),
  L('Careers and systems', 'Where a clinical career goes.', [
    N('Careers in care', 'career|pathway|explorer'),
    N('Health systems', 'system|management|administration'),
    N('Leadership and quality', 'leadership|quality|improvement|safety')]),
 ],
 'entrepreneurship': [
  L('What entrepreneurship is', 'Opportunity, risk and the shape of a startup.', [
    N('Entrepreneurial thinking', 'entrepreneurship|entrepreneur|startup'),
    N('Innovation', 'innovation|ideation|creativity'),
    N('Founders and teams', 'founder|team|co-founder')]),
  L('Find and test an idea', 'Kill the idea cheaply if it deserves it.', [
    N('Market research', 'market|research|customer discovery'),
    N('Validation', 'validation|experiment|prototype|mvp'),
    N('Competitive analysis', 'competitive|positioning|differentiat')]),
  L('Money', 'Pricing, unit economics and fundraising.', [
    N('Financial planning', 'financial|planning|budget'),
    N('Fundraising', 'fundrais|investor|venture capital|grant'),
    N('Pricing and revenue', 'pricing|revenue|business model')]),
  L('Build and sell', 'A first version in front of a first paying customer.', [
    N('Build the product', 'product|digital business|build'),
    N('Marketing and sales', 'marketing|sales|growth'),
    N('Operations', 'operation|supply|process')]),
  L('Scale and lead', 'Hiring, negotiating and the strategy once it works.', [
    N('Scaling', 'scal|growth|expansion'),
    N('Negotiation', 'negotiat|deal|persuasion'),
    N('Leadership', 'leadership|management|culture')]),
 ],
 'agriculture': [
  L('Soil, plants and climate', 'What a crop needs and what the soil supplies.', [
    N('Soil science', 'soil'),
    N('Plant and crop science', 'plant|crop|agronom|horticultur'),
    N('Climate and water', 'climate|water|irrigation')]),
  L('Farming practice', 'Practices that make a farm productive.', [
    N('Crop production', 'crop production|farming|agricultural'),
    N('Livestock', 'livestock|animal|poultry|dairy'),
    N('Pest and disease', 'pest|disease|fertil|protection')]),
  L('Sustainability', 'Feeding people without ruining the land.', [
    N('Regenerative agriculture', 'regenerative|organic|agroecolog'),
    N('Agroforestry', 'agroforest|forest|tree'),
    N('Food systems', 'food|supply chain|value chain')]),
  L('Economics and policy', 'Costs, prices and the rules.', [
    N('Farm economics', 'economic|farm management|cost'),
    N('Markets and trade', 'market|trade|price'),
    N('Policy and extension', 'policy|extension|rural')]),
  L('Work in the field', 'Research, extension and the job.', [
    N('Research and trials', 'research method|field trial|experiment design|data collection|research design'),
    N('Extension and community', 'extension|community|training'),
    N('Enterprise and careers', 'business|enterprise|career')]),
 ],
 'english-communication': [
  L('Everyday English', 'The English of ordinary situations.', [
    N('First English', 'beginner|basic english|everyday'),
    N('Introductions and small talk', 'introducing|about you|small talk|social'),
    N('Getting around', 'places|travel|city|shopping')]),
  L('English for work', 'The language of a meeting and a clear message.', [
    N('Business English', 'business english|professional english'),
    N('Remote and global teams', 'global teams|remote|workplace'),
    N('Writing at work', 'email|writing|report')]),
  L('English for study', 'Academic reading, writing and register.', [
    N('Academic writing', 'academic writing|essay|writing'),
    N('Academic discussion', 'academic discussion|seminar|speaking'),
    N('Reading for study', 'reading|critical reading|note-taking')]),
  L('Speaking and listening', 'Pronunciation, listening and holding the floor.', [
    N('Pronunciation', 'pronunciation|phonetic|accent'),
    N('Listening', 'listening|comprehension'),
    N('Grammar', 'grammar|tense|verb')]),
  L('Prove the level', 'The exams that make it official.', [
    N('TOEFL', 'toefl'),
    N('IELTS', 'ielts'),
    N('Test strategies', 'test-taking|exam|preparation|strategy')]),
 ],
 'sustainable-agriculture': [
  L('Soil and water', 'The two resources a farm cannot replace.', [
    N('Soil health', 'soil'),
    N('Water management', 'water|irrigation|drainage'),
    N('Nutrients and carbon', 'nutrient|carbon|compost|fertil')]),
  L('Sustainable practice', 'Regenerative methods and what the evidence says.', [
    N('Regenerative farming', 'regenerative|organic|conservation'),
    N('Agroforestry and biodiversity', 'agroforest|biodivers|forest'),
    N('Integrated systems', 'integrated|rotat|livestock|silvopasture|mixed farm|polyculture')]),
  L('Climate and policy', 'The climate a farm plans around, and the rules.', [
    N('Climate adaptation', 'climate|adaptation|resilience'),
    N('Policy and markets', 'policy|market|subsid|trade'),
    N('Certification and standards', 'certif|standard|sustainab')]),
  L('Measure and improve', 'Prove the practice works.', [
    N('Monitoring and data', 'monitor|data|measurement'),
    N('Life-cycle and footprint', 'life cycle|footprint|emission'),
    N('Farm planning', 'plan|management|business')]),
  L('Work in the field', 'Research, extension and the job.', [
    N('Research and trials', 'research method|field trial|experiment design|data collection|research design'),
    N('Extension and training', 'extension|training|community'),
    N('Enterprise', 'enterprise|business|career')]),
 ],
 'civil-engineering': [
  L('Mechanics and materials', 'What a structure has to survive.', [
    N('Statics and mechanics', 'statics|mechanics|structural analysis'),
    N('Materials', 'construction materials|concrete|steel design'),
    N('Mathematics and physics', 'engineering mathematics|statics|physics for engineer|calculus')]),
  L('Structures', 'Design a structure that stands.', [
    N('Structural design', 'structural design|design of structure|beam|column'),
    N('Loads and analysis', 'load|analysis|finite element'),
    N('Earthquake and wind', 'earthquake|seismic|wind load')]),
  L('Construction', 'The process that puts it up.', [
    N('Construction management', 'construction management|project|planning'),
    N('Methods and equipment', 'construction method|equipment|site'),
    N('Cost and contracts', 'cost|contract|estimat')]),
  L('Infrastructure', 'Water, transport and the ground under it.', [
    N('Water and wastewater', 'water|wastewater|hydraul|drainage'),
    N('Transport', 'transport|traffic|highway|road'),
    N('Geotechnical', 'geotech|foundation|soil mechanic')]),
  L('Practise civil engineering', 'A project with safety, cost and the environment around it.', [
    N('Design project', 'project|capstone|design project'),
    N('Safety and standards', 'safety|standard|code|ethic'),
    N('Sustainability', 'sustainab|environmental impact|climate')]),
 ],
})

# A course title must also clear its family's anchor: a keyword hit alone pulled
# "Foundations of World Culture" into geotechnical engineering and "Build personal
# resilience" into personas. The anchor says what the family is about.
ANCHORS = {
 'general': r'.',
 'business': r'business|management|manager|leader|market|financ|account|strateg|entrepreneur|sales|econom|project|operation|brand|customer|negotiat|supply chain|human resource|invest|organisation|organization',
 'software-engineering': r'software|program|code|coding|developer|algorithm|data structure|system design|architect|test|git|python|java|javascript|engineering|agile|refactor|api|object',
 'health': r'health|medical|medicine|anatomy|physiolog|nursing|clinical|patient|nutrition|epidemi|disease|first aid|pharmac|wellbeing|well-being|fitness|mental',
 'data-science': r'data|statistic|analytic|python|sql|visuali|machine learning|regression|pandas|excel|tableau|database|r programming',
 'data-ai': r'machine learning|deep learning|neural|artificial intelligence|\bai\b|python|data|model|tensorflow|pytorch|\bllm|nlp|computer vision|prompt|generative',
 'cloud-devops': r'cloud|aws|azure|gcp|google cloud|devops|kubernetes|docker|terraform|ci/cd|linux|server|infrastructure|deploy|container|git',
 'cybersecurity': r'security|cyber|hack|penetration|cryptograph|malware|forensic|threat|privacy|encryption|\bsoc\b|risk',
 'web': r'web|html|css|javascript|react|frontend|front-end|http|browser|node|angular|vue|sass|responsive|\bdom\b',
 'mobile': r'mobile|android|\bios\b|swift|kotlin|flutter|dart|\bapp\b|iphone|react native',
 'design': r'design|\bux\b|\bui\b|user experience|user interface|figma|prototyp|wireframe|typograph|colour|color|brand|visual|usability|sketch|adobe|canva|portfolio|illustrat',
 'design-practice': r'design|\bux\b|\bui\b|figma|prototyp|typograph|illustrat|graphic|motion|\b3d\b|render|photoshop|drawing|\bart\b|colour|color|brand|visual',
 'fintech': r'fintech|financ|payment|bank|blockchain|crypto|insur|invest|trading|accounting|money|ledger|lending|defi',
 'science': r'science|physics|chemistry|biology|astronom|mathematic|statistic|calculus|algebra|\blab\b|research method|evolution|geolog|ecolog',
 'engineering': r'engineer|mechanic|thermal|fluid|circuit|material|manufactur|structural|energy|robot|control|static|dynamic',
 'global-languages': r'spanish|french|german|chinese|japanese|arabic|italian|portuguese|korean|russian|language|grammar|vocabular|pronunciation|conversation|translation|hindi',
 'humanities': r'history|philosoph|literature|ethic|religion|\bart\b|culture|writing|politic|sociolog|anthropolog|classic|poetry|music',
 'digital-marketing': r'marketing|\bseo\b|social media|advertis|brand|content|email marketing|analytic|copywrit|campaign|growth|google ads|affiliate|influencer',
 'web-development': r'web|html|css|javascript|php|wordpress|django|node|react|full.?stack|backend|frontend|\bapi\b|database|sql|hosting|http',
 'education': r'education|teaching|teacher|learn|pedagog|curriculum|classroom|assess|student|school|instruction|tutor|online course|\bmooc',
 'corporate-law': r'law|legal|contract|compliance|regulation|intellectual property|copyright|corporate|gdpr|patent|litigation',
 'networking': r'network|cisco|\btcp\b|\bip\b|routing|switch|wireless|packet|protocol|\bdns\b|wifi|\blan\b|\bwan\b|subnet',
 'mechanical-engineering': r'mechanic|thermal|fluid|machine|manufactur|materials? science|\bcad\b|solidworks|robot|thermodynamic|vibrat|turbine|combustion|hvac|machining',
 'public-health': r'public health|epidemi|health|population|disease|nutrition|vaccin|global health|policy|sanitation|biostatistic|community health',
 'electrical-engineering': r'electrical|electronic|circuit|signal|power|voltage|semiconductor|embedded|arduino|microcontroller|control system|\bpcb\b|motor|analog|digital logic',
 'medicine-healthcare': r'medic|clinic|patient|nursing|anatomy|diagnos|pharmacolog|surgery|health|emergency|physiolog',
 'entrepreneurship': r'entrepreneur|startup|start-up|venture|business model|pitch|innovation|founder|small business|fundrais',
 'agriculture': r'agri|farm|crop|soil|livestock|plant|horticult|irrigation|pest|harvest|food system|dairy|poultry',
 'english-communication': r'english|\besl\b|\befl\b|toefl|ielts|pronunciation|grammar|vocabular|writing|speaking|listening|conversation|academic english|business english',
 'sustainable-agriculture': r'sustainab|agri|farm|soil|organic|climate|irrigation|permacult|conservation|food system|environment',
 'civil-engineering': r'civil|structural|construction|geotech|soil mechanic|concrete|steel|water|wastewater|transport|highway|bridge|survey|earthquake|seismic|infrastructure',
}
