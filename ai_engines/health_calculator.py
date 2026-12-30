def calculate_ecosystem_health(
    species_diversity: float,      # Range: 0 - 100
    population_stability: float,   # Range: 0 - 100
    habitat_quality: float,        # Range: 0 - 100
    endangered_status: float,      # Range: 0 - 100
    environmental_conditions: float # Range: 0 - 100
) -> dict:
    """
    Implements the Weighted Scoring Model from Module 10:
    - Species Diversity (30%)
    - Population Stability (25%)
    - Habitat Quality (20%)
    - Endangered Species Status (15%)
    - Environmental Conditions (10%)
    """
    score = (
        (species_diversity * 0.30) +
        (population_stability * 0.25) +
        (habitat_quality * 0.20) +
        (endangered_status * 0.15) +
        (environmental_conditions * 0.10)
    )
    
    # Evaluate status threshold based on criteria
    if score >= 85:
        status = "Excellent"
    elif score >= 70:
        status = "Healthy"
    elif score >= 50:
        status = "Moderate Concern"
    elif score >= 30:
        status = "Vulnerable"
    else:
        status = "Critical"
        
    return {
        "ecosystem_health_score": round(score, 2),
        "conservation_status": status
    }