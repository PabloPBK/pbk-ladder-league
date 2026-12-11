import assert from "node:assert/strict";
import test from "node:test";
import { combineZz2Results, parseZz2Csv, parseZz2Results } from "../lib/data/zz2-circuit-import";

test("medal export groups partner rows and ignores registration user IDs and additional medals", () => {
  const csv = [
    "BracketType,EventTitle,IsAdditionalMedal,GoldTeam_FirstName,GoldTeam_LastName,GoldTeam_UserID,SilverTeam_FirstName,SilverTeam_LastName,SilverTeam_UserID",
    "Mens Doubles,Men 3.5,False,A,One,123456,C,Three,888111",
    "Mens Doubles,Men 3.5,False,B,Two,234567,D,Four,999222",
    "Mens Doubles,Men 3.5,True,E,Five,345678,,,",
  ].join("\n");
  const medalTeams = parseZz2Csv(csv);
  assert.deepEqual(medalTeams.map((team) => [team.place, team.players.length, team.format, team.partial]), [
    [1, 2, "Gender Doubles", true], [2, 2, "Gender Doubles", true],
  ]);
  assert.ok(medalTeams.flatMap((team) => team.players).every((player) => player.dupr === ""));
  const workbookRows = [
    ["Tournament results"],
    ["Division", "Team Name", "Player 1 Name", "Player 1 DUPR ID", "Player 2 Name", "Player 2 DUPR ID"],
    ["Division : Men 3.5", "Named team", "B Two", "BBC222", "A One", "AAC111"],
    ["Division : Men 3.5", "Additional team", "X One", "", "Y Two", ""],
  ];
  const roster = parseZz2Results(workbookRows);
  assert.equal(roster[0].place, 0);
  const combined = combineZz2Results(medalTeams, roster);
  assert.equal(combined.length, 3);
  assert.equal(combined[0].place, 1);
  assert.equal(combined[0].players[0].dupr, "BBC222");
  assert.throws(() => parseZz2Results([["Order ID", "Payment Made"]]), /Registration and order sheets/);
});
