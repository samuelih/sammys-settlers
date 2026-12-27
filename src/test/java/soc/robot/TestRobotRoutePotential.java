/**
 * Tests the robot's check of current route placements.
 */
package soc.robot;

import soc.game.SOCGame;
import soc.game.SOCPlayer;

import org.junit.Test;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

/**
 * Regression tests for stale routes in a newly computed building plan.
 * @since 2.7.00
 */
public class TestRobotRoutePotential
{
    /**
     * A player with independent road and ship potentials at one test edge.
     * @since 2.7.00
     */
    private static class TestPlayer extends SOCPlayer
    {
        private boolean road, ship;

        TestPlayer()
        {
            super(0, new SOCGame("route-potential"));
        }

        @Override
        public boolean isPotentialRoad(final int edge)
        {
            return (edge == 0x608) && road;
        }

        @Override
        public boolean isPotentialShip(final int edge)
        {
            return (edge == 0x608) && ship;
        }
    }

    /**
     * A rejected road must not be requested again, even if the edge is a potential ship.
     */
    @Test
    public void testStaleRoute()
    {
        final TestPlayer player = new TestPlayer();
        final SOCPossibleRoad road = new SOCPossibleRoad(player, 0x608, null);
        final SOCPossibleShip ship = new SOCPossibleShip(player, 0x608, true, null);

        player.road = true;
        assertTrue(SOCRobotBrain.isCurrentRoutePotential(player, road));
        assertFalse(SOCRobotBrain.isCurrentRoutePotential(player, ship));

        player.road = false;
        player.ship = true;
        assertFalse(SOCRobotBrain.isCurrentRoutePotential(player, road));
        assertTrue(SOCRobotBrain.isCurrentRoutePotential(player, ship));

        player.ship = false;
        assertFalse(SOCRobotBrain.isCurrentRoutePotential(player, ship));
        assertTrue(SOCRobotBrain.isCurrentRoutePotential(player, new SOCPossibleCard(player, 0)));
    }
}
