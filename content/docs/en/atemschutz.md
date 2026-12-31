# Breathing apparatus monitoring

Time control of the breathing apparatus teams: on the page **Breathing apparatus monitoring**<!-- not-ios -->, in the phone widget and on the watch (Wear OS)<!-- /not-ios --><!-- ios --> and in the widget<!-- /ios -->. The workflow and the statuses are the same everywhere.

## Workflow and status

![Workflow of a team: ready, deployed, pause, deployment ended, dismissed](/docs-assets/diagrams/atemschutz-ablauf-en.png)

- **Ready** The team is equipped and waits for its order. No time is running yet
- **Deployed** Time control and warnings run from the start
- **Pause** The demand valve is disconnected. Time left and warnings rest until "Resume"
- **Deployment ended** The team is back and equips itself again. Only then choose "Ready again"
- **Dismissed** The team is no longer available

### Dismiss or hand over to the staging area

- **Dismiss team** The team is done and is not assigned again, not at the staging area either
- **Hand over to the staging area** The team stays available. The staging area supplies it, keeps it ready and assigns it to a unit again

A team can be recorded by the unit (monitoring page<!-- not-ios -->, phone or watch<!-- /not-ios -->) or directly at the staging area (page of the staging area). Teams recorded there are first handed over with **Assign to a unit**.

The staging area is only needed at larger operations and is responsible for logistics. It is always the group commander of the unit who sends the team in, never the staging area. Both are possible from "Ready" and "Deployment ended", not while deployed.

## Warning on every page

When a warning is due, it appears at the top of **every** page of the app, with sound and vibration. The sound repeats every minute, from the retreat time on every 30 seconds, until you tap **Acknowledge**.

- You are warned about the teams of your unit ("my unit") and about teams you recorded or took over yourself
- Acknowledging applies to this device and this warning only. The next one sounds again
- Browsers allow sound only after you have tapped the page once. If that is missing, the warning says so
- Tapping the warning opens the breathing apparatus monitoring

## Instructions

### Run a team

1. Select the operation and open the breathing apparatus monitoring
2. **Add team**<!-- not-ios --> (**New team** on the watch)<!-- /not-ios -->. No field is mandatory, the name "Trupp 1", "Trupp 2" and so on is already filled in
3. Tap **Create and start …**, enter the pressure and tap **Start deployment**. With **Save** the team stays ready and can be started later. Fire brigade, names and unit can be added at any time with the pencil on the team
4. Record the reports: pressure, **At target**, **Pause**, **Retreat**. The pressure report starts with the estimated pressure: compare it with the reported one and change it if needed
5. When the team comes out: **End deployment**
6. Once it is equipped again: **Ready again**. Otherwise **Hand over to the staging area** or **Dismiss team**

<!-- not-ios -->
### On the watch

1. Open **Breathing apparatus** in the watch app
2. Tap **New team**. No names are needed, the team is called "Trupp 1", "Trupp 2" and so on
3. Set the pressure with − and + or the crown and tap **Start**. Swipe up for **Hand over to staging area** and **Dismiss team**
4. Every report is confirmed before it is saved. The estimated pressure is suggested: compare it with the reported one, change it if needed and tap **Save**. If the team has not reported a pressure, swipe up and tap **Without pressure** (not for a pressure check)

"As of" shows how old the data is. It only moves on when something changes for the teams. **Refresh** fetches the current state from the server; the phone needs a network connection for that.

Names and fire brigade can be added later on the page. The tile and the watch face shortcut **Breathing apparatus monitoring** give quick access.

:::warning
The warnings of the watch are not exact to the minute and do not replace the monitoring.
:::
<!-- /not-ios -->
