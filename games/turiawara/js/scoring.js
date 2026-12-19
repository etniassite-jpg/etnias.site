(function (TW) {
  'use strict';

  TW.scoring = {
    distanceMeters: 0,
    coins: 0,
    obstaclesCleared: 0,
    huntersNeutralized: 0,
    bonusPoints: 0,
    lives: 4,
    maxLives: 4,

    reset: function () {
      this.distanceMeters = 0;
      this.coins = 0;
      this.obstaclesCleared = 0;
      this.huntersNeutralized = 0;
      this.bonusPoints = 0;
      this.lives = this.maxLives;
    },

    addDistance: function (meters) {
      this.distanceMeters += meters;
    },

    addCoin: function () {
      this.coins += 1;
    },

    addObstacleCleared: function () {
      this.obstaclesCleared += 1;
    },

    addHunterNeutralized: function () {
      this.huntersNeutralized += 1;
    },

    loseLife: function () {
      this.lives = Math.max(0, this.lives - 1);
      return this.lives;
    },

    healLife: function () {
      if (this.lives < this.maxLives) {
        this.lives += 1;
        return true;
      }
      this.bonusPoints += 30;
      return false;
    },

    getTotalScore: function () {
      var distPts = Math.floor(this.distanceMeters / 10) * 10;
      var coinPts = this.coins * 20;
      var obsPts = this.obstaclesCleared * 10;
      var hunterPts = this.huntersNeutralized * 50;
      return distPts + coinPts + obsPts + hunterPts + this.bonusPoints;
    }
  };
})(window.Turiawara = window.Turiawara || {});
