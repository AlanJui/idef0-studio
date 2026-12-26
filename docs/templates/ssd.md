# 系統循序圖（SSD）模版

```plantuml
@startuml

skinparam defaultFontName Microsoft JhengHei
skinparam defaultFontSize 14

title 修改作業的產出名稱（初步需求）

actor "使用者" as User
participant "系統" as System

User -> System : 希望修改某項作業的產出名稱

System --> User : 提供修改後的作業資料

note over User, System
尚待釐清

1. 如何指定作業？
2. 如何指定欲修改的產出？
3. 修改後是否影響其他作業？
4. 如何確認修改結果？
5. 是否允許放棄修改？
   end note

@enduml
```
