# Limitations

What CardioVanta cannot do, or cannot show. Nothing here can be fixed by more code alone.

## All of it

- It is a study project. It is not a medical device, it is not clinically validated, and it must not be used for a
  diagnosis, a treatment or an emergency.
- No doctor has reviewed the texts. Each fact names its source, but a source can be summed up wrongly.
- The code, the tests and the questions used to check Maya were all written by the same project. That is a check, not
  independent proof.

## The probability of coronary artery disease

- **Small and old data.** The 13-input model learned from 242 patients of one hospital (Cleveland, 1980s). The 9-input
  model learned from 736 patients of three hospitals of the same time.
- **The 13-input model has not been tested at another hospital.** Three of its inputs are mostly missing there.
- **The 9-input model works less well in some places:** ROC-AUC 0.889 in Hungary, 0.744 at Long Beach.
- **The 61 set-aside patients are not an independent test.** Several early experiments scored them. No headline result
  relies on them.
- **Two models, not one before and after.** The two estimates in Case Studio come from different models that learned from
  different patients. The difference between them is not the effect of the scans alone, and it is not a controlled comparison.
- **No clinical threshold.** There is no percentage above which someone is "positive".
- **Reasons are not causes.** They show what moved the model's score away from an average patient of its data.
- **Rare groups:** fewer than 20 patients had `cp=3`, `restecg=2` or `slope=0` in some analyses, so nothing reliable can be
  said about them.
- **Unusual values:** a value outside the range of the data gets a warning, because the model has never seen one like it.
  Values no living person can have are refused.

## The ECG reader

- It looks for signs of an infarct, new or old, in three walls. It cannot tell a new one from an old one, and it does not
  cover the posterior wall.
- It learned from one German archive (1989 to 1996). Other hospitals and machines are untested.
- It misses infarcts and raises false alarms. A flag for the lateral wall is right about one time in five.
- The public site reads seven prepared samples only. There is no upload.

## The pulse experiment

- It has never been compared with a pulse meter on real people.
- Movement, weak light and make-up make it harder, and this method is known to work less well on darker skin.

## Maya

- She answers from written lessons and checked facts. On 153 questions with a lesson, she found the right one 142 times
  with the full library on the developer's computer, and **97 times on the public site**, which does not have that library.
- Her emergency rules are fixed phrases. They caught 100 of 125 new phrasings the first time (all are covered now), so an
  unusual way of saying it can still be missed. The page always shows a line telling people to call for help.
- Longer written answers, voice input and live speech work only on a computer with the local library.

## The 3D heart

- It is an educational composite, not a scan of one person. Blood flow and the beat are illustrations.
- Some parts have a name and a place but no explanation.
- Speed on real phones has not been measured.

## The website

- The limit on how often one visitor can ask is kept per server instance. It stops a runaway page, not a planned attack.
- There is no uptime monitoring and no automatic way back if a release goes wrong ([deployment](deployment.md)).
