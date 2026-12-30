from sqlalchemy import Column, Integer, String, Date, ForeignKey
from geoalchemy2 import Geometry  # Handles GIS coordinates
from app.database import Base

class Survey(Base):
    __tablename__ = "surveys"

    id = Column(Integer, primary_key=True, index=True)
    survey_name = Column(String, nullable=False)
    protected_area = Column(String, nullable=False)  # e.g., "Serengeti"
    survey_date = Column(Date, nullable=False)
    
    # Represents latitude/longitude coordinates using PostGIS (SRID 4326)
    location = Column(Geometry(geometry_type="POINT", srid=4326))
    habitat_type = Column(String, nullable=False)  # e.g., "Savannah"